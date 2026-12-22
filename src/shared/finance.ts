import type { AuthorizedPayload, PageQuery } from './ipc';
import type { CreateOrderItemDTO, PayMethod, PaymentEntryDTO } from './order';

export interface RefundOrderDTO extends AuthorizedPayload {
  orderId: number;
  amount: number; // 分
  reason: string;
}

export interface VoidOrderDTO extends AuthorizedPayload {
  orderId: number;
  reason: string;
}

export interface RefundItemDTO extends AuthorizedPayload {
  orderId: number;
  itemId: number;
  reason: string;
}

export interface AddOrderItemDTO extends AuthorizedPayload {
  orderId: number;
  item: CreateOrderItemDTO;
  /** 新增衣物需要补收的款项（为空表示记入订单欠款） */
  payments?: PaymentEntryDTO[];
  remark?: string;
}

export interface RefundBreakdown {
  balanceFen: number;
  balancePrincipalFen: number;
  balanceGiftFen: number;
  wechatFen: number;
  alipayFen: number;
  cashFen: number;
  restoredCardTimes: number;
  restoredPoints: number;
}

export interface RefundResultVO {
  orderId: number;
  orderNo: string;
  refundedFen: number;
  breakdown: RefundBreakdown;
}

export interface ShiftStatsVO {
  orderCount: number;
  receivedItemCount: number;
  pickedItemCount: number;
  orderIncomeCash: number;
  orderIncomeWechat: number;
  orderIncomeAlipay: number;
  orderIncomeBalance: number;
  rechargeCash: number;
  rechargeWechat: number;
  rechargeAlipay: number;
  cardSaleCash: number;
  cardSaleWechat: number;
  cardSaleAlipay: number;
  storageFeeTotal: number;
  refundCash: number;
  refundWechat: number;
  refundAlipay: number;
  refundBalance: number;
  expenseCash: number;
  expenseOther: number;
  cardDeductTimes: number;
  /** 现金收入合计（订单现金 + 充值现金 + 售卡现金 + 保管费现金） */
  totalCashIn: number;
  /** 应有现金 = 备用金 + 现金收入 - 现金退款 - 现金支出 */
  expectedCashFen: number;
}

export interface ShiftVO {
  id: number;
  staffId: number;
  staffName: string;
  startAt: string;
  endAt: string | null;
  openingCashFen: number;
  expectedCashFen: number;
  actualCashFen: number | null;
  cashDiffFen: number;
  diffReason: string | null;
  status: 'open' | 'closed';
  isCrossDay: boolean;
  stats: ShiftStatsVO;
}

export interface OpenShiftDTO {
  openingCashFen: number;
}

export interface CloseShiftDTO {
  shiftId: number;
  actualCashFen: number;
  diffReason?: string;
}

export interface ShiftQuery extends PageQuery {
  staffId?: number;
  startDate?: string;
  endDate?: string;
}

export interface ExpenseVO {
  id: number;
  category: string;
  amount: number;
  payMethod: 'cash' | 'wechat' | 'alipay' | 'bank';
  occurredAt: string;
  orderId: number | null;
  orderItemId: number | null;
  staffId: number;
  staffName: string;
  shiftId: number | null;
  remark: string | null;
  createdAt: string;
}

export interface CreateExpenseDTO {
  category: string;
  amount: number; // 分
  payMethod: 'cash' | 'wechat' | 'alipay' | 'bank';
  occurredAt?: string;
  remark?: string;
}

export interface ExpenseQuery extends PageQuery {
  category?: string;
  payMethod?: string;
  startDate?: string;
  endDate?: string;
}

export interface ExpenseListResultVO {
  items: ExpenseVO[];
  total: number;
  page: number;
  pageSize: number;
  totalAmountFen: number;
  byCategory: Array<{ category: string; amountFen: number; count: number }>;
}

export type PayMethodKey = PayMethod;
