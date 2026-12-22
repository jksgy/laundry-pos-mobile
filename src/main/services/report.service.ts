import dayjs from 'dayjs';
import { getSqlite } from '@main/db';
import { todayDateStr } from '@main/utils/time';
import { exportExcelFile } from '@main/utils/excelExport';
import type {
  BusinessSummaryVO,
  CategoryStatVO,
  DailyTrendPointVO,
  DashboardVO,
  ExpenseReportVO,
  MemberReportVO,
  PayMethodStatVO,
  ProfitReportVO,
  ReportRangeQuery,
  ServiceStatVO,
  StaffStatVO
} from '@shared/report';

const PAY_METHOD_LABELS: Record<string, string> = {
  cash: '现金',
  wechat: '微信',
  alipay: '支付宝',
  balance: '会员余额',
  bank: '银行卡'
};

function rangeBounds(range: ReportRangeQuery): { start: string; end: string } {
  return {
    start: `${range.startDate} 00:00:00`,
    end: `${range.endDate} 23:59:59`
  };
}

/**
 * 报表统计服务（全部核心统计使用 SQLite SQL 聚合完成，不加载明细到内存）
 * 口径严格遵循 docs/报表口径.md
 */
export const reportService = {
  /**
   * 对核心报表 SQL 执行 EXPLAIN QUERY PLAN，供测试与诊断验证索引命中
   */
  explainCoreQueries(range: ReportRangeQuery): Array<{ name: string; plan: string[] }> {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);
    const queries: Array<{ name: string; sql: string; params: unknown[] }> = [
      {
        name: 'payment_by_created',
        sql: `SELECT pay_method, sum(amount) FROM payment WHERE created_at BETWEEN ? AND ? GROUP BY pay_method`,
        params: [start, end]
      },
      {
        name: 'orders_by_created',
        sql: `SELECT count(*), sum(total_count) FROM orders WHERE created_at BETWEEN ? AND ? AND order_status != 'voided'`,
        params: [start, end]
      },
      {
        name: 'expense_by_occurred',
        sql: `SELECT category, sum(amount) FROM expense WHERE occurred_at BETWEEN ? AND ? GROUP BY category`,
        params: [start, end]
      }
    ];

    return queries.map((q) => {
      const rows = sqlite
        .prepare(`EXPLAIN QUERY PLAN ${q.sql}`)
        .all(...q.params) as Array<{ detail: string }>;
      return { name: q.name, plan: rows.map((r) => r.detail) };
    });
  },

  dashboard(): DashboardVO {
    const sqlite = getSqlite();
    const today = todayDateStr();
    const todayStart = `${today} 00:00:00`;
    const todayEnd = `${today} 23:59:59`;
    const start7 = dayjs(today).subtract(6, 'day').format('YYYY-MM-DD');

    const todaySummary = this.businessSummary({ startDate: today, endDate: today });

    // 待取总数 & 超期 7 / 30 天未取
    const d7 = dayjs(today).subtract(7, 'day').format('YYYY-MM-DD') + ' 23:59:59';
    const d30 = dayjs(today).subtract(30, 'day').format('YYYY-MM-DD') + ' 23:59:59';
    const itemSnap = sqlite
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'DONE' THEN 1 ELSE 0 END) AS readyCount,
          SUM(CASE WHEN status = 'DONE' AND done_at IS NOT NULL AND done_at <= ? THEN 1 ELSE 0 END) AS overdue7Count,
          SUM(CASE WHEN status = 'DONE' AND done_at IS NOT NULL AND done_at <= ? THEN 1 ELSE 0 END) AS overdue30Count
        FROM order_item`
      )
      .get(d7, d30) as {
      readyCount: number | null;
      overdue7Count: number | null;
      overdue30Count: number | null;
    };

    const newMemRow = sqlite
      .prepare(`SELECT count(*) AS cnt FROM member WHERE created_at BETWEEN ? AND ?`)
      .get(todayStart, todayEnd) as { cnt: number };

    const lowStockRow = sqlite
      .prepare(
        `SELECT count(*) AS cnt FROM consumable WHERE status = 'active' AND stock <= min_stock`
      )
      .get() as { cnt: number };

    // 今日支付方式分布（只计入订单与保管费收款）
    const todayPayRows = sqlite
      .prepare(
        `SELECT pay_method AS payMethod, coalesce(sum(amount), 0) AS amountFen
         FROM payment
         WHERE created_at BETWEEN ? AND ? AND direction = 'in' AND biz_type IN ('order', 'storage_fee')
         GROUP BY pay_method`
      )
      .all(todayStart, todayEnd) as Array<{ payMethod: string; amountFen: number }>;

    const trend = this.dailyTrend({ startDate: start7, endDate: today });

    return {
      todayRealIncomeFen: todaySummary.realIncomeFen,
      todayBalanceConsumeFen: todaySummary.balanceConsumeFen,
      todayOrderCount: todaySummary.orderCount,
      todayItemCount: todaySummary.itemCount,
      todayPickedCount: todaySummary.pickedCount,
      readyCount: itemSnap?.readyCount ?? 0,
      todayNewMemberCount: newMemRow?.cnt ?? 0,
      todayRechargeFen: todaySummary.rechargeFen,
      overdue7Count: itemSnap?.overdue7Count ?? 0,
      overdue30Count: itemSnap?.overdue30Count ?? 0,
      lowStockCount: lowStockRow?.cnt ?? 0,
      last7DaysTrend: trend.map((t) => ({
        date: t.date,
        realIncomeFen: t.realIncomeFen,
        balanceConsumeFen: t.balanceConsumeFen,
        orderCount: t.orderCount
      })),
      todayPayMethods: todayPayRows.map((p) => ({
        payMethod: p.payMethod,
        label: PAY_METHOD_LABELS[p.payMethod] ?? p.payMethod,
        amountFen: p.amountFen
      }))
    };
  },

  businessSummary(range: ReportRangeQuery): BusinessSummaryVO {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);

    const payAgg = sqlite
      .prepare(
        `SELECT
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') AND pay_method IN ('cash','wechat','alipay') THEN amount ELSE 0 END), 0) AS realIncomeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') AND pay_method='balance' THEN amount ELSE 0 END), 0) AS balanceConsumeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type='recharge' THEN amount ELSE 0 END), 0) AS rechargeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type='card_sale' THEN amount ELSE 0 END), 0) AS cardSaleFen,
          coalesce(sum(CASE WHEN direction='out' AND pay_method IN ('cash','wechat','alipay') THEN abs(amount) ELSE 0 END), 0) AS refundNonBalanceFen,
          coalesce(sum(CASE WHEN direction='out' AND pay_method='balance' THEN abs(amount) ELSE 0 END), 0) AS refundBalanceFen
        FROM payment
        WHERE created_at BETWEEN ? AND ?`
      )
      .get(start, end) as {
      realIncomeFen: number;
      balanceConsumeFen: number;
      rechargeFen: number;
      cardSaleFen: number;
      refundNonBalanceFen: number;
      refundBalanceFen: number;
    };

    const ordAgg = sqlite
      .prepare(
        `SELECT
          count(*) AS orderCount,
          coalesce(sum(total_count), 0) AS itemCount,
          coalesce(sum(payable_amount), 0) AS totalPayable
        FROM orders
        WHERE created_at BETWEEN ? AND ? AND order_status != 'voided'`
      )
      .get(start, end) as { orderCount: number; itemCount: number; totalPayable: number };

    const pickRow = sqlite
      .prepare(
        `SELECT count(*) AS cnt FROM order_item WHERE picked_up_at BETWEEN ? AND ?`
      )
      .get(start, end) as { cnt: number };

    const orderCount = ordAgg?.orderCount ?? 0;
    const realIncomeFen = payAgg?.realIncomeFen ?? 0;
    const balanceConsumeFen = payAgg?.balanceConsumeFen ?? 0;
    const rechargeFen = payAgg?.rechargeFen ?? 0;
    const cardSaleFen = payAgg?.cardSaleFen ?? 0;
    const refundNonBalanceFen = payAgg?.refundNonBalanceFen ?? 0;
    const refundBalanceFen = payAgg?.refundBalanceFen ?? 0;

    return {
      orderCount,
      itemCount: ordAgg?.itemCount ?? 0,
      pickedCount: pickRow?.cnt ?? 0,
      realIncomeFen,
      balanceConsumeFen,
      totalOrderRevenueFen: realIncomeFen + balanceConsumeFen,
      rechargeFen,
      cardSaleFen,
      refundNonBalanceFen,
      refundBalanceFen,
      netCashflowFen: realIncomeFen + rechargeFen + cardSaleFen - refundNonBalanceFen,
      avgOrderFen: orderCount > 0 ? Math.round((ordAgg?.totalPayable ?? 0) / orderCount) : 0
    };
  },

  byPayMethod(range: ReportRangeQuery): PayMethodStatVO[] {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);
    const rows = sqlite
      .prepare(
        `SELECT
          pay_method AS payMethod,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') THEN amount ELSE 0 END), 0) AS orderInFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type='recharge' THEN amount ELSE 0 END), 0) AS rechargeInFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type='card_sale' THEN amount ELSE 0 END), 0) AS cardSaleInFen,
          coalesce(sum(CASE WHEN direction='out' THEN abs(amount) ELSE 0 END), 0) AS refundOutFen
        FROM payment
        WHERE created_at BETWEEN ? AND ?
        GROUP BY pay_method`
      )
      .all(start, end) as Array<{
      payMethod: string;
      orderInFen: number;
      rechargeInFen: number;
      cardSaleInFen: number;
      refundOutFen: number;
    }>;

    const map = new Map(rows.map((r) => [r.payMethod, r]));
    const methods = ['cash', 'wechat', 'alipay', 'balance'];
    return methods.map((m) => {
      const r = map.get(m);
      const orderInFen = r?.orderInFen ?? 0;
      const rechargeInFen = r?.rechargeInFen ?? 0;
      const cardSaleInFen = r?.cardSaleInFen ?? 0;
      const refundOutFen = r?.refundOutFen ?? 0;
      return {
        payMethod: m,
        label: PAY_METHOD_LABELS[m] ?? m,
        orderInFen,
        rechargeInFen,
        cardSaleInFen,
        refundOutFen,
        netFen: orderInFen + rechargeInFen + cardSaleInFen - refundOutFen
      };
    });
  },

  byCategory(range: ReportRangeQuery): CategoryStatVO[] {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);
    return sqlite
      .prepare(
        `SELECT
          oi.category_name AS categoryName,
          count(*) AS itemCount,
          coalesce(sum(oi.final_amount), 0) AS amountFen
        FROM order_item oi
        INNER JOIN orders o ON o.id = oi.order_id
        WHERE o.created_at BETWEEN ? AND ? AND o.order_status != 'voided' AND oi.status != 'VOIDED'
        GROUP BY oi.category_name
        ORDER BY amountFen DESC, itemCount DESC`
      )
      .all(start, end) as CategoryStatVO[];
  },

  byService(range: ReportRangeQuery): ServiceStatVO[] {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);
    return sqlite
      .prepare(
        `SELECT
          oi.service_type_name AS serviceTypeName,
          count(*) AS itemCount,
          coalesce(sum(oi.final_amount), 0) AS amountFen
        FROM order_item oi
        INNER JOIN orders o ON o.id = oi.order_id
        WHERE o.created_at BETWEEN ? AND ? AND o.order_status != 'voided' AND oi.status != 'VOIDED'
        GROUP BY oi.service_type_name
        ORDER BY amountFen DESC, itemCount DESC`
      )
      .all(start, end) as ServiceStatVO[];
  },

  byStaff(range: ReportRangeQuery): StaffStatVO[] {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);

    const staffs = sqlite.prepare(`SELECT id, name FROM staff ORDER BY id ASC`).all() as Array<{
      id: number;
      name: string;
    }>;

    const ordRows = sqlite
      .prepare(
        `SELECT staff_id AS staffId, count(*) AS orderCount, coalesce(sum(total_count), 0) AS itemCount
         FROM orders
         WHERE created_at BETWEEN ? AND ? AND order_status != 'voided'
         GROUP BY staff_id`
      )
      .all(start, end) as Array<{ staffId: number; orderCount: number; itemCount: number }>;
    const ordMap = new Map(ordRows.map((r) => [r.staffId, r]));

    const payRows = sqlite
      .prepare(
        `SELECT
          staff_id AS staffId,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') AND pay_method IN ('cash','wechat','alipay') THEN amount ELSE 0 END), 0) AS realIncomeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') AND pay_method='balance' THEN amount ELSE 0 END), 0) AS balanceConsumeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('recharge','card_sale') THEN amount ELSE 0 END), 0) AS rechargeFen,
          coalesce(sum(CASE WHEN direction='out' THEN abs(amount) ELSE 0 END), 0) AS refundFen
        FROM payment
        WHERE created_at BETWEEN ? AND ?
        GROUP BY staff_id`
      )
      .all(start, end) as Array<{
      staffId: number;
      realIncomeFen: number;
      balanceConsumeFen: number;
      rechargeFen: number;
      refundFen: number;
    }>;
    const payMap = new Map(payRows.map((r) => [r.staffId, r]));

    return staffs.map((s) => {
      const o = ordMap.get(s.id);
      const p = payMap.get(s.id);
      return {
        staffId: s.id,
        staffName: s.name,
        orderCount: o?.orderCount ?? 0,
        itemCount: o?.itemCount ?? 0,
        realIncomeFen: p?.realIncomeFen ?? 0,
        balanceConsumeFen: p?.balanceConsumeFen ?? 0,
        rechargeFen: p?.rechargeFen ?? 0,
        refundFen: p?.refundFen ?? 0
      };
    });
  },

  memberStats(range: ReportRangeQuery): MemberReportVO {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);
    const today = todayDateStr();
    const d30 = dayjs(today).subtract(30, 'day').format('YYYY-MM-DD') + ' 23:59:59';
    const d90 = dayjs(today).subtract(90, 'day').format('YYYY-MM-DD') + ' 23:59:59';

    const newMem = sqlite
      .prepare(`SELECT count(*) AS cnt FROM member WHERE created_at BETWEEN ? AND ?`)
      .get(start, end) as { cnt: number };

    const recAgg = sqlite
      .prepare(
        `SELECT
          coalesce(sum(pay_amount), 0) AS payTotal,
          coalesce(sum(gift_amount), 0) AS giftTotal
         FROM recharge_record
         WHERE created_at BETWEEN ? AND ? AND status = 'completed'`
      )
      .get(start, end) as { payTotal: number; giftTotal: number };

    const balConsume = sqlite
      .prepare(
        `SELECT coalesce(sum(amount), 0) AS total
         FROM payment
         WHERE created_at BETWEEN ? AND ? AND direction = 'in' AND pay_method = 'balance'`
      )
      .get(start, end) as { total: number };

    const liability = sqlite
      .prepare(
        `SELECT
          count(*) AS activeCnt,
          coalesce(sum(principal_balance), 0) AS principalTotal,
          coalesce(sum(gift_balance), 0) AS giftTotal,
          coalesce(sum(CASE WHEN last_visit_at IS NULL OR last_visit_at < ? THEN 1 ELSE 0 END), 0) AS sleep30,
          coalesce(sum(CASE WHEN last_visit_at IS NULL OR last_visit_at < ? THEN 1 ELSE 0 END), 0) AS sleep90
         FROM member
         WHERE status = 'active'`
      )
      .get(d30, d90) as {
      activeCnt: number;
      principalTotal: number;
      giftTotal: number;
      sleep30: number;
      sleep90: number;
    };

    const pTotal = liability?.principalTotal ?? 0;
    const gTotal = liability?.giftTotal ?? 0;

    return {
      newMemberCount: newMem?.cnt ?? 0,
      rechargeTotalFen: recAgg?.payTotal ?? 0,
      rechargeGiftFen: recAgg?.giftTotal ?? 0,
      balanceConsumeFen: balConsume?.total ?? 0,
      totalActiveMembers: liability?.activeCnt ?? 0,
      totalPrincipalLiabilityFen: pTotal,
      totalGiftLiabilityFen: gTotal,
      totalLiabilityFen: pTotal + gTotal,
      sleeping30Count: liability?.sleep30 ?? 0,
      sleeping90Count: liability?.sleep90 ?? 0
    };
  },

  expenseStats(range: ReportRangeQuery): ExpenseReportVO {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);

    const byCategory = sqlite
      .prepare(
        `SELECT category, coalesce(sum(amount), 0) AS amountFen, count(*) AS count
         FROM expense
         WHERE occurred_at BETWEEN ? AND ?
         GROUP BY category
         ORDER BY amountFen DESC`
      )
      .all(start, end) as Array<{ category: string; amountFen: number; count: number }>;

    const byPay = sqlite
      .prepare(
        `SELECT pay_method AS payMethod, coalesce(sum(amount), 0) AS amountFen
         FROM expense
         WHERE occurred_at BETWEEN ? AND ?
         GROUP BY pay_method`
      )
      .all(start, end) as Array<{ payMethod: string; amountFen: number }>;

    const totalExpenseFen = byCategory.reduce((s, c) => s + c.amountFen, 0);

    return {
      totalExpenseFen,
      byCategory,
      byPayMethod: byPay.map((p) => ({
        payMethod: p.payMethod,
        label: PAY_METHOD_LABELS[p.payMethod] ?? p.payMethod,
        amountFen: p.amountFen
      }))
    };
  },

  profit(range: ReportRangeQuery): ProfitReportVO {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);
    const summary = this.businessSummary(range);
    const exp = this.expenseStats(range);

    const ordRef = sqlite
      .prepare(
        `SELECT coalesce(sum(abs(amount)), 0) AS total
         FROM payment
         WHERE created_at BETWEEN ? AND ? AND direction = 'out' AND biz_type = 'order_refund'`
      )
      .get(start, end) as { total: number };

    const orderRevenueFen = summary.totalOrderRevenueFen;
    const orderRefundFen = ordRef?.total ?? 0;
    const netBusinessRevenueFen = orderRevenueFen - orderRefundFen;

    return {
      orderRevenueFen,
      orderRefundFen,
      netBusinessRevenueFen,
      totalExpenseFen: exp.totalExpenseFen,
      grossProfitFen: netBusinessRevenueFen - exp.totalExpenseFen
    };
  },

  dailyTrend(range: ReportRangeQuery): DailyTrendPointVO[] {
    const sqlite = getSqlite();
    const { start, end } = rangeBounds(range);

    const payByDay = sqlite
      .prepare(
        `SELECT
          substr(created_at, 1, 10) AS dt,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') AND pay_method IN ('cash','wechat','alipay') THEN amount ELSE 0 END), 0) AS realIncomeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type IN ('order','storage_fee') AND pay_method='balance' THEN amount ELSE 0 END), 0) AS balanceConsumeFen,
          coalesce(sum(CASE WHEN direction='in' AND biz_type='recharge' THEN amount ELSE 0 END), 0) AS rechargeFen
        FROM payment
        WHERE created_at BETWEEN ? AND ?
        GROUP BY substr(created_at, 1, 10)`
      )
      .all(start, end) as Array<{
      dt: string;
      realIncomeFen: number;
      balanceConsumeFen: number;
      rechargeFen: number;
    }>;

    const ordByDay = sqlite
      .prepare(
        `SELECT substr(created_at, 1, 10) AS dt, count(*) AS cnt
         FROM orders
         WHERE created_at BETWEEN ? AND ? AND order_status != 'voided'
         GROUP BY substr(created_at, 1, 10)`
      )
      .all(start, end) as Array<{ dt: string; cnt: number }>;

    const expByDay = sqlite
      .prepare(
        `SELECT substr(occurred_at, 1, 10) AS dt, coalesce(sum(amount), 0) AS amt
         FROM expense
         WHERE occurred_at BETWEEN ? AND ?
         GROUP BY substr(occurred_at, 1, 10)`
      )
      .all(start, end) as Array<{ dt: string; amt: number }>;

    const payMap = new Map(payByDay.map((r) => [r.dt, r]));
    const ordMap = new Map(ordByDay.map((r) => [r.dt, r.cnt]));
    const expMap = new Map(expByDay.map((r) => [r.dt, r.amt]));

    const points: DailyTrendPointVO[] = [];
    let cursor = dayjs(range.startDate);
    const endDay = dayjs(range.endDate);
    let guard = 0;
    while ((cursor.isBefore(endDay) || cursor.isSame(endDay, 'day')) && guard < 400) {
      const dt = cursor.format('YYYY-MM-DD');
      const p = payMap.get(dt);
      points.push({
        date: dt,
        realIncomeFen: p?.realIncomeFen ?? 0,
        balanceConsumeFen: p?.balanceConsumeFen ?? 0,
        rechargeFen: p?.rechargeFen ?? 0,
        expenseFen: expMap.get(dt) ?? 0,
        orderCount: ordMap.get(dt) ?? 0
      });
      cursor = cursor.add(1, 'day');
      guard += 1;
    }

    return points;
  },

  async exportReportExcel(
    range: ReportRangeQuery,
    filePath: string,
    includeProfit: boolean
  ): Promise<void> {
    const summary = this.businessSummary(range);
    const payMethods = this.byPayMethod(range);
    const categories = this.byCategory(range);
    const staffs = this.byStaff(range);
    const expenses = this.expenseStats(range);
    const trend = this.dailyTrend(range);

    const sheets = [
      {
        name: '营业概况',
        columns: [
          { header: '统计区间', key: 'range' },
          { header: '有效订单数', key: 'orderCount', type: 'number' as const },
          { header: '收衣件数', key: 'itemCount', type: 'number' as const },
          { header: '营业实收(元)', key: 'realIncomeFen', type: 'money' as const },
          { header: '余额消费(元)', key: 'balanceConsumeFen', type: 'money' as const },
          { header: '充值收款(元)', key: 'rechargeFen', type: 'money' as const },
          { header: '售卡收款(元)', key: 'cardSaleFen', type: 'money' as const },
          { header: '非余额退款(元)', key: 'refundNonBalanceFen', type: 'money' as const },
          { header: '现金流净收入(元)', key: 'netCashflowFen', type: 'money' as const },
          { header: '客单价(元)', key: 'avgOrderFen', type: 'money' as const }
        ],
        rows: [
          {
            range: `${range.startDate} ~ ${range.endDate}`,
            ...summary
          }
        ]
      },
      {
        name: '支付方式明细',
        columns: [
          { header: '支付方式', key: 'label' },
          { header: '订单实收(元)', key: 'orderInFen', type: 'money' as const },
          { header: '充值收款(元)', key: 'rechargeInFen', type: 'money' as const },
          { header: '售卡收款(元)', key: 'cardSaleInFen', type: 'money' as const },
          { header: '退款(元)', key: 'refundOutFen', type: 'money' as const },
          { header: '净额(元)', key: 'netFen', type: 'money' as const }
        ],
        rows: payMethods as unknown as Array<Record<string, unknown>>
      },
      {
        name: '品类销售排行',
        columns: [
          { header: '品类', key: 'categoryName' },
          { header: '件数', key: 'itemCount', type: 'number' as const },
          { header: '金额(元)', key: 'amountFen', type: 'money' as const }
        ],
        rows: categories as unknown as Array<Record<string, unknown>>
      },
      {
        name: '员工业绩',
        columns: [
          { header: '员工', key: 'staffName' },
          { header: '开单数', key: 'orderCount', type: 'number' as const },
          { header: '收衣件数', key: 'itemCount', type: 'number' as const },
          { header: '实收(元)', key: 'realIncomeFen', type: 'money' as const },
          { header: '余额消费(元)', key: 'balanceConsumeFen', type: 'money' as const },
          { header: '充值售卡(元)', key: 'rechargeFen', type: 'money' as const },
          { header: '退款(元)', key: 'refundFen', type: 'money' as const }
        ],
        rows: staffs as unknown as Array<Record<string, unknown>>
      },
      {
        name: '支出统计',
        columns: [
          { header: '支出分类', key: 'category' },
          { header: '笔数', key: 'count', type: 'number' as const },
          { header: '金额(元)', key: 'amountFen', type: 'money' as const }
        ],
        rows: expenses.byCategory as unknown as Array<Record<string, unknown>>
      },
      {
        name: '每日趋势',
        columns: [
          { header: '日期', key: 'date' },
          { header: '订单数', key: 'orderCount', type: 'number' as const },
          { header: '营业实收(元)', key: 'realIncomeFen', type: 'money' as const },
          { header: '余额消费(元)', key: 'balanceConsumeFen', type: 'money' as const },
          { header: '充值(元)', key: 'rechargeFen', type: 'money' as const },
          { header: '支出(元)', key: 'expenseFen', type: 'money' as const }
        ],
        rows: trend as unknown as Array<Record<string, unknown>>
      }
    ];

    if (includeProfit) {
      const prof = this.profit(range);
      sheets.push({
        name: '经营利润',
        columns: [
          { header: '统计区间', key: 'range' },
          { header: '营业总收入(元)', key: 'orderRevenueFen', type: 'money' as const },
          { header: '订单退款(元)', key: 'orderRefundFen', type: 'money' as const },
          { header: '净营业收入(元)', key: 'netBusinessRevenueFen', type: 'money' as const },
          { header: '总支出(元)', key: 'totalExpenseFen', type: 'money' as const },
          { header: '毛利润(元)', key: 'grossProfitFen', type: 'money' as const }
        ],
        rows: [{ range: `${range.startDate} ~ ${range.endDate}`, ...prof }]
      });
    }

    await exportExcelFile(filePath, { sheets });
  }
};
