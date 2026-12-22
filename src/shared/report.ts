export interface ReportRangeQuery {
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
}

export interface DashboardVO {
  todayRealIncomeFen: number; // 今日实收（现金+微信+支付宝，不含余额）
  todayBalanceConsumeFen: number; // 今日余额消费
  todayOrderCount: number;
  todayItemCount: number;
  todayPickedCount: number;
  readyCount: number;
  todayNewMemberCount: number;
  todayRechargeFen: number;
  overdue7Count: number;
  overdue30Count: number;
  lowStockCount: number;
  last7DaysTrend: Array<{
    date: string;
    realIncomeFen: number;
    balanceConsumeFen: number;
    orderCount: number;
  }>;
  todayPayMethods: Array<{
    payMethod: string;
    label: string;
    amountFen: number;
  }>;
}

export interface BusinessSummaryVO {
  orderCount: number;
  itemCount: number;
  pickedCount: number;
  realIncomeFen: number; // 营业实收（不含余额）
  balanceConsumeFen: number; // 余额消费
  totalOrderRevenueFen: number; // 实收 + 余额消费
  rechargeFen: number; // 充值收款
  cardSaleFen: number; // 售卡收款
  refundNonBalanceFen: number; // 非余额退款（现金/微信/支付宝）
  refundBalanceFen: number; // 退回余额
  netCashflowFen: number; // (营业实收 + 充值 + 售卡) - 非余额退款
  avgOrderFen: number; // 客单价
}

export interface PayMethodStatVO {
  payMethod: string;
  label: string;
  orderInFen: number;
  rechargeInFen: number;
  cardSaleInFen: number;
  refundOutFen: number;
  netFen: number;
}

export interface CategoryStatVO {
  categoryName: string;
  itemCount: number;
  amountFen: number;
}

export interface ServiceStatVO {
  serviceTypeName: string;
  itemCount: number;
  amountFen: number;
}

export interface StaffStatVO {
  staffId: number;
  staffName: string;
  orderCount: number;
  itemCount: number;
  realIncomeFen: number;
  balanceConsumeFen: number;
  rechargeFen: number;
  refundFen: number;
}

export interface MemberReportVO {
  newMemberCount: number;
  rechargeTotalFen: number;
  rechargeGiftFen: number;
  balanceConsumeFen: number;
  totalActiveMembers: number;
  totalPrincipalLiabilityFen: number;
  totalGiftLiabilityFen: number;
  totalLiabilityFen: number;
  sleeping30Count: number;
  sleeping90Count: number;
}

export interface ExpenseReportVO {
  totalExpenseFen: number;
  byCategory: Array<{ category: string; amountFen: number; count: number }>;
  byPayMethod: Array<{ payMethod: string; label: string; amountFen: number }>;
}

export interface ProfitReportVO {
  orderRevenueFen: number; // 营业实收 + 余额消费
  orderRefundFen: number; // 订单退款
  netBusinessRevenueFen: number; // orderRevenueFen - orderRefundFen
  totalExpenseFen: number;
  grossProfitFen: number; // netBusinessRevenueFen - totalExpenseFen
}

export interface DailyTrendPointVO {
  date: string;
  realIncomeFen: number;
  balanceConsumeFen: number;
  rechargeFen: number;
  expenseFen: number;
  orderCount: number;
}

export interface ConsumableVO {
  id: number;
  name: string;
  unit: string;
  spec: string | null;
  stock: number;
  minStock: number;
  unitPriceFen: number;
  status: 'active' | 'disabled';
  isLowStock: boolean;
  updatedAt: string;
}

export interface SaveConsumableDTO {
  id?: number;
  name: string;
  unit: string;
  spec?: string | null;
  minStock: number;
  unitPriceFen: number;
  status?: 'active' | 'disabled';
}

export interface ConsumableStockChangeDTO {
  consumableId: number;
  type: 'in' | 'out';
  quantity: number;
  remark?: string;
}

export interface DemoDataResultVO {
  mode: 'demo' | 'perf';
  membersCreated: number;
  ordersCreated: number;
  elapsedMs: number;
}
