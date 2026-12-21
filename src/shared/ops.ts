import type { AuthorizedPayload, PageQuery } from './ipc';
import type { ItemAccessoryInput, ItemStatus, OrderStatus, PayMethod, PaymentEntryDTO, PayStatus } from './order';

export interface RackVO {
  id: number;
  rackNo: string;
  rowCode: string;
  slotNo: number;
  status: 'free' | 'occupied' | 'disabled';
  orderItemId: number | null;
  itemNo: string | null;
  orderNo: string | null;
  categoryName: string | null;
  customerName: string | null;
  customerPhone: string | null;
  doneAt: string | null;
}

export interface GenerateRacksDTO {
  rows: string[]; // 如 ['A', 'B', 'C']
  countPerRow: number; // 如 20
}

export interface ItemListQuery extends PageQuery {
  status?: ItemStatus;
  keyword?: string; // 衣物号 / 订单号 / 顾客 / 手机号 / 格架号
  categoryId?: number;
  startDate?: string;
  endDate?: string;
  overdueDays?: number; // 超期未取天数（>= 7 / 30 / 90）
}

export interface ItemListVO {
  id: number;
  orderId: number;
  orderNo: string;
  itemNo: string;
  customerName: string;
  customerPhone: string;
  categoryId: number;
  categoryName: string;
  serviceTypeName: string;
  color: string | null;
  status: ItemStatus;
  rackNo: string | null;
  isUrgent: boolean;
  expectedPickupDate: string;
  doneAt: string | null;
  pickedUpAt: string | null;
  exceptionType: string | null;
  daysInShop: number;
  daysSinceDone: number;
  createdAt: string;
}

export interface ItemStatusLogVO {
  id: number;
  fromStatus: ItemStatus | null;
  toStatus: ItemStatus;
  staffId: number;
  staffName: string;
  remark: string | null;
  createdAt: string;
}

export interface ItemDetailVO extends ItemListVO {
  brand: string | null;
  defects: string[];
  accessories: ItemAccessoryInput[];
  photos: string[];
  remark: string | null;
  finalAmount: number;
  orderStatus: OrderStatus;
  payStatus: PayStatus;
  logs: ItemStatusLogVO[];
}

export interface TransitionItemsDTO extends AuthorizedPayload {
  itemIds?: number[];
  itemNos?: string[];
  toStatus: ItemStatus;
  rackNo?: string | null;
  remark?: string;
}

export interface TransitionResultItem {
  itemId: number;
  itemNo: string;
  categoryName: string;
  customerName: string;
  ok: boolean;
  rackNo: string | null;
  message: string;
}

export interface RewashItemDTO {
  itemId: number;
  reason: string;
}

export type ExceptionType = 'lost' | 'damaged' | 'unwashable';

export interface RegisterExceptionDTO extends AuthorizedPayload {
  itemId: number;
  exceptionType: ExceptionType;
  description: string;
  compensationFen: number;
  payMethod: 'cash' | 'wechat' | 'alipay' | 'bank';
}

export interface PickupCustomerCandidate {
  customerName: string;
  customerPhone: string;
  memberId: number | null;
  unpickedCount: number;
}

export interface PickupOrderItemVO {
  id: number;
  orderId: number;
  itemNo: string;
  categoryName: string;
  serviceTypeName: string;
  color: string | null;
  status: ItemStatus;
  rackNo: string | null;
  defects: string[];
  accessories: ItemAccessoryInput[];
  photos: string[];
  doneAt: string | null;
  storageFeeFen: number;
  daysSinceDone: number;
  isUrgent: boolean;
}

export interface PickupOrderGroupVO {
  orderId: number;
  orderNo: string;
  createdAt: string;
  expectedPickupDate: string;
  payableAmount: number;
  paidAmount: number;
  unpaidAmount: number;
  payStatus: PayStatus;
  orderStatus: OrderStatus;
  items: PickupOrderItemVO[];
}

export interface PickupSearchResultVO {
  /** 当尾号/姓名匹配到多位顾客时返回候选列表 */
  candidates: PickupCustomerCandidate[];
  /** 唯一定位到顾客后返回完整未取分组 */
  customer: {
    customerName: string;
    customerPhone: string;
    memberId: number | null;
    memberBalanceFen: number;
  } | null;
  orders: PickupOrderGroupVO[];
}

export interface ExecutePickupDTO extends AuthorizedPayload {
  itemIds: number[];
  /** 是否强制取走未完成衣物（需店长授权） */
  forceUnfinished?: boolean;
  /** 减免的保管费（分），大于 0 需店长授权 */
  waiveStorageFeeFen?: number;
  waiveReason?: string;
  /** 本次结清欠款 + 保管费的支付明细 */
  payments: PaymentEntryDTO[];
  /** 是否同时打印取衣凭证 */
  printVoucher?: boolean;
}

export interface ExecutePickupResultVO {
  pickedCount: number;
  storageFeeChargedFen: number;
  debtPaidFen: number;
  affectedOrderNos: string[];
}

export interface HomeReminderItemVO {
  itemId: number;
  itemNo: string;
  orderNo: string;
  customerName: string;
  customerPhone: string;
  categoryName: string;
  rackNo: string | null;
  expectedPickupDate: string;
  doneAt: string | null;
  overdueDays: number;
}

export interface HomeRemindersVO {
  readyCount: number; // 待取总数（DONE）
  todayDueCount: number; // 今日应取
  overdue7Count: number;
  overdue30Count: number;
  overdue90Count: number;
  todayDueItems: HomeReminderItemVO[];
  overdue7Items: HomeReminderItemVO[];
  overdue30Items: HomeReminderItemVO[];
  overdue90Items: HomeReminderItemVO[];
}

export type ExpensePayMethod = Exclude<PayMethod, 'balance'> | 'bank';
