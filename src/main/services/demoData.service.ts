import dayjs from 'dayjs';
import { getSqlite } from '@main/db';
import { todayDateStr } from '@main/utils/time';
import type { DemoDataResultVO } from '@shared/report';

/**
 * 确定性伪随机数生成器（LCG），保证测试与演示数据分布稳定可复现
 */
function createRng(seed = 20261222) {
  let state = seed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * 演示数据与性能压测数据生成器：
 * - demo 模式：3 个月数据，500 会员，约 8000 订单（周末/晚高峰分布），含充值、退款、作废、交班、支出
 * - perf 模式：默认 50,000 会员，100,000 订单，采用单事务预编译 SQL 高速写入（秒级完成）
 */
export const demoDataService = {
  generate(
    mode: 'demo' | 'perf',
    staffId: number,
    customCounts?: { members?: number; orders?: number }
  ): DemoDataResultVO {
    const startMs = Date.now();
    const sqlite = getSqlite();
    const rng = createRng(mode === 'demo' ? 20260601 : 20260909);

    const targetMembers = customCounts?.members ?? (mode === 'demo' ? 500 : 50000);
    const targetOrders = customCounts?.orders ?? (mode === 'demo' ? 8000 : 100000);

    const levels = sqlite.prepare(`SELECT id FROM member_level ORDER BY sort ASC`).all() as Array<{
      id: number;
    }>;
    const cats = sqlite
      .prepare(`SELECT id, name FROM category WHERE status = 'active' LIMIT 20`)
      .all() as Array<{ id: number; name: string }>;
    const srvs = sqlite
      .prepare(`SELECT id, name FROM service_type WHERE status = 'active' LIMIT 4`)
      .all() as Array<{ id: number; name: string }>;

    if (levels.length === 0 || cats.length === 0 || srvs.length === 0) {
      throw new Error('请先初始化商品品类与会员等级后再生成演示数据');
    }

    const today = dayjs(todayDateStr());
    const surnames = ['张', '王', '李', '赵', '陈', '刘', '杨', '黄', '周', '吴', '林', '孙'];
    const titles = ['先生', '女士'];
    const payMethods = ['wechat', 'alipay', 'cash', 'balance'] as const;
    const expCategories = ['洗涤耗材', '水电燃气', '包装袋衣架', '设备维修', '房租物业'];
    const batchPrefix = String(Date.now()).slice(-4);

    const insertMember = sqlite.prepare(
      `INSERT OR IGNORE INTO member
        (phone, name, pinyin, gender, level_id, principal_balance, gift_balance, points, total_recharge, total_consume, visit_count, last_visit_at, tags_json, status, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '["演示数据"]', 'active', ?, ?, ?)`
    );
    const insertRecharge = sqlite.prepare(
      `INSERT INTO recharge_record (member_id, rule_id, pay_amount, gift_amount, pay_method, staff_id, status, created_at)
       VALUES (?, NULL, ?, ?, ?, ?, 'completed', ?)`
    );
    const insertOrder = sqlite.prepare(
      `INSERT INTO orders
        (order_no, member_id, customer_name, customer_phone, total_count, original_amount, member_discount_amount, order_discount_amount, round_off_amount, card_deduct_amount, points_deduct_amount, payable_amount, paid_amount, refunded_amount, pay_status, order_status, expected_pickup_date, is_urgent, staff_id, created_at, updated_at, voided_at, void_reason)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, 0, 0, 0, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?)`
    );
    const insertOrderItem = sqlite.prepare(
      `INSERT INTO order_item
        (order_id, item_no, category_id, category_name, service_type_id, service_type_name, price_mode, unit_price, quantity_x100, addons_json, addon_amount, original_amount, final_amount, is_urgent, status, done_at, picked_up_at, pickup_staff_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'piece', ?, 100, '[]', 0, ?, ?, 0, ?, ?, ?, ?, ?)`
    );
    const insertPayment = sqlite.prepare(
      `INSERT INTO payment
        (order_id, biz_type, pay_method, amount, direction, balance_principal, balance_gift, staff_id, shift_id, remark, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`
    );
    const insertExpense = sqlite.prepare(
      `INSERT INTO expense
        (category, amount, pay_method, occurred_at, staff_id, remark, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );

    const run = sqlite.transaction(() => {
      // 1. 批量生成会员
      const createdMemberIds: Array<{ id: number; phone: string; name: string }> = [];
      const phonePrefix = mode === 'demo' ? '158' : '159';

      for (let i = 0; i < targetMembers; i++) {
        const phone = `${phonePrefix}${String(Number(batchPrefix) * 10000 + i).slice(-8).padStart(8, '0')}`;
        const name = `${surnames[i % surnames.length]}${titles[i % 2]}${i % 100}`;
        const dayOffset = Math.floor(rng() * 90);
        const createdAt = today.subtract(dayOffset, 'day').format('YYYY-MM-DD') + ' 10:30:00';
        const lastVisitOffset = Math.floor(rng() * Math.max(1, dayOffset + 1));
        const lastVisitAt = today.subtract(lastVisitOffset, 'day').format('YYYY-MM-DD') + ' 18:20:00';
        const lvl = levels[Math.floor(rng() * levels.length)].id;
        const principal = Math.floor(rng() * 8) * 10000;
        const gift = Math.floor(principal * 0.1);

        const info = insertMember.run(
          phone,
          name,
          name.toLowerCase(),
          i % 2 === 0 ? 'female' : 'male',
          lvl,
          principal,
          gift,
          Math.floor(rng() * 500),
          principal,
          Math.floor(rng() * 50000),
          Math.floor(rng() * 10) + 1,
          lastVisitAt,
          staffId,
          createdAt,
          createdAt
        );
        if (info.changes > 0) {
          const mid = Number(info.lastInsertRowid);
          if (createdMemberIds.length < 2000) {
            createdMemberIds.push({ id: mid, phone, name });
          }
          if (mode === 'demo' && principal > 0 && i % 3 === 0) {
            const pm = i % 2 === 0 ? 'wechat' : 'alipay';
            insertRecharge.run(mid, principal, gift, pm, staffId, createdAt);
            insertPayment.run(null, 'recharge', pm, principal, 'in', 0, 0, staffId, '演示充值', createdAt);
          }
        }
      }

      // 2. 批量生成订单与支付流水（周末与晚高峰权重更高）
      for (let i = 0; i < targetOrders; i++) {
        let dayOffset = Math.floor(rng() * 90);
        // 周末权重提升
        if (rng() < 0.3) {
          const candidate = today.subtract(dayOffset, 'day');
          const dow = candidate.day();
          if (dow !== 0 && dow !== 6) {
            dayOffset = Math.max(0, dayOffset - (6 - dow));
          }
        }
        const dt = today.subtract(dayOffset, 'day');
        const hour = rng() < 0.45 ? 17 + Math.floor(rng() * 4) : 9 + Math.floor(rng() * 8);
        const minute = Math.floor(rng() * 60);
        const dateStr = dt.format('YYYY-MM-DD');
        const createdAt = `${dateStr} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`;
        const pickupDate = dt.add(3, 'day').format('YYYY-MM-DD');

        const orderNo = `D${batchPrefix}${String(i + 1).padStart(6, '0')}`;
        const useMem = createdMemberIds.length > 0 && rng() < 0.6;
        const mem = useMem ? createdMemberIds[i % createdMemberIds.length] : null;
        const itemCount = mode === 'demo' ? (rng() < 0.6 ? 2 : 1) : 1;
        const unitPrice = (15 + Math.floor(rng() * 5) * 10) * 100;
        const totalAmt = unitPrice * itemCount;

        const isVoided = mode === 'demo' && i % 80 === 0;
        const isDoneOrPicked = dayOffset >= 3 && !isVoided;
        const isPicked = dayOffset >= 5 && !isVoided;
        const orderStatus = isVoided ? 'voided' : isPicked ? 'completed' : 'in_progress';
        const itemStatus = isVoided ? 'VOIDED' : isPicked ? 'PICKED' : isDoneOrPicked ? 'DONE' : 'WASHING';
        const payStatus = isVoided ? 'refunded' : 'paid';
        const refunded = isVoided ? totalAmt : 0;

        const ordInfo = insertOrder.run(
          orderNo,
          mem?.id ?? null,
          mem?.name ?? '散客',
          mem?.phone ?? '',
          itemCount,
          totalAmt,
          totalAmt,
          totalAmt,
          refunded,
          payStatus,
          orderStatus,
          pickupDate,
          staffId,
          createdAt,
          createdAt,
          isVoided ? createdAt : null,
          isVoided ? '演示作废' : null
        );
        const orderId = Number(ordInfo.lastInsertRowid);

        const doneAt = isDoneOrPicked ? dt.add(2, 'day').format('YYYY-MM-DD') + ' 16:00:00' : null;
        const pickedAt = isPicked ? dt.add(4, 'day').format('YYYY-MM-DD') + ' 18:00:00' : null;

        for (let k = 0; k < itemCount; k++) {
          const cat = cats[(i + k) % cats.length];
          const srv = srvs[(i + k) % srvs.length];
          insertOrderItem.run(
            orderId,
            `${orderNo}-${String(k + 1).padStart(2, '0')}`,
            cat.id,
            cat.name,
            srv.id,
            srv.name,
            unitPrice,
            unitPrice,
            unitPrice,
            itemStatus,
            doneAt,
            pickedAt,
            isPicked ? staffId : null,
            createdAt
          );
        }

        const pm = useMem && rng() < 0.35 ? 'balance' : payMethods[i % 3];
        insertPayment.run(
          orderId,
          'order',
          pm,
          totalAmt,
          'in',
          pm === 'balance' ? totalAmt : 0,
          0,
          staffId,
          '演示收款',
          createdAt
        );
        if (isVoided) {
          insertPayment.run(
            orderId,
            'order_refund',
            pm,
            totalAmt,
            'out',
            pm === 'balance' ? totalAmt : 0,
            0,
            staffId,
            '演示作废退款',
            createdAt
          );
        }
      }

      // 3. 演示支出（最近 90 天约 60 笔）
      if (mode === 'demo') {
        for (let i = 0; i < 60; i++) {
          const dt = today.subtract(Math.floor(rng() * 90), 'day').format('YYYY-MM-DD') + ' 14:00:00';
          const cat = expCategories[i % expCategories.length];
          const amt = (50 + Math.floor(rng() * 300)) * 100;
          insertExpense.run(cat, amt, i % 2 === 0 ? 'wechat' : 'cash', dt, staffId, '演示支出', dt);
        }
      }
    });

    run();

    return {
      mode,
      membersCreated: targetMembers,
      ordersCreated: targetOrders,
      elapsedMs: Date.now() - startMs
    };
  }
};
