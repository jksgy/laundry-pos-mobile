import type { AuthorizedPayload, PageQuery } from './ipc';
import type { PriceMode, PricingAddonInput } from './pricing';
import type { RoundOffRule } from './settings';

export type PayMethod = 'cash' | 'wechat' | 'alipay' | 'balance';
export type PayStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';
export type OrderStatus = 'in_progress' | 'partial_picked' | 'completed' | 'voided';
export type ItemStatus =
  | 'RECEIVED'
  | 'WASHING'
  | 'DONE'
  | 'PICKED'
  | 'REWASH'
  | 'EXCEPTION'
  | 'VOIDED';

export interface ItemAccessoryInput {
  name: string;
  qty: number;
}

export interface CreateOrderItemDTO {
  categoryId: number;
  serviceTypeId: number;
  priceMode: PriceMode;
  unitPrice: number; // 分
  /** 是否人工改价（用于校验 ORDER_EDIT_PRICE 权限） */
  priceEdited?: boolean;
  quantityX100: number;
  addons: PricingAddonInput[];
  color?: string | null;
  brand?: string | null;
  defects: string[];
  defectRemark?: string;
  accessories: ItemAccessoryInput[];
  photoPaths: string[];
  isUrgent?: boolean;
  memberCardId?: number | null;
  remark?: string | null;
}

export interface PaymentEntryDTO {
  payMethod: PayMethod;
  /** 实付金额（分） */
  amount: number;
}

export interface CreateOrderDTO extends AuthorizedPayload {
  memberId?: number | null;
  customerName: string;
  customerPhone: string;
  items: CreateOrderItemDTO[];
  orderDiscountFen?: number;
  orderDiscountPermille?: number;
  pointsDeductFen?: number;
  roundOffRule?: RoundOffRule;
  /** 前端计价引擎算出的应收金额（分），后端重算校验必须严格一致 */
  expectedPayableAmount: number;
  /** 本次支付列表（为空表示取衣时付/挂账） */
  payments: PaymentEntryDTO[];
  expectedPickupDate: string; // YYYY-MM-DD
  remark?: string | null;
  /** 如果来自挂单，建单成功后自动删除对应挂单 */
  heldOrderId?: number | null;
}

export interface OrderSummaryVO {
  id: number;
  orderNo: string;
  memberId: number | null;
  customerName: string;
  customerPhone: string;
  totalCount: number;
  originalAmount: number;
  payableAmount: number;
  paidAmount: number;
  refundedAmount: number;
  payStatus: PayStatus;
  orderStatus: OrderStatus;
  expectedPickupDate: string;
  isUrgent: boolean;
  staffId: number;
  staffName: string;
  remark: string | null;
  createdAt: string;
}

export interface OrderItemVO {
  id: number;
  orderId: number;
  itemNo: string;
  categoryId: number;
  categoryName: string;
  serviceTypeId: number;
  serviceTypeName: string;
  priceMode: PriceMode;
  unitPrice: number;
  quantityX100: number;
  addons: PricingAddonInput[];
  addonAmount: number;
  originalAmount: number;
  finalAmount: number;
  memberCardId: number | null;
  color: string | null;
  brand: string | null;
  defects: string[];
  accessories: ItemAccessoryInput[];
  photos: string[];
  isUrgent: boolean;
  status: ItemStatus;
  rackNo: string | null;
  doneAt: string | null;
  pickedUpAt: string | null;
  remark: string | null;
  createdAt: string;
}

export interface PaymentRecordVO {
  id: number;
  orderId: number | null;
  bizType: string;
  payMethod: PayMethod;
  amount: number;
  direction: 'in' | 'out';
  balancePrincipal: number;
  balanceGift: number;
  staffId: number;
  staffName: string;
  remark: string | null;
  createdAt: string;
}

export interface OrderDetailVO extends OrderSummaryVO {
  memberDiscountAmount: number;
  orderDiscountAmount: number;
  roundOffAmount: number;
  cardDeductAmount: number;
  pointsDeductAmount: number;
  voidedAt: string | null;
  voidReason: string | null;
  items: OrderItemVO[];
  payments: PaymentRecordVO[];
}

export interface OrderQuery extends PageQuery {
  keyword?: string; // 单号 / 手机号 / 姓名
  startDate?: string;
  endDate?: string;
  orderStatus?: OrderStatus;
  payStatus?: PayStatus;
  payMethod?: PayMethod;
  staffId?: number;
  isUrgent?: boolean;
}

export interface HeldOrderVO {
  id: number;
  customerName: string;
  customerPhone: string;
  itemCount: number;
  dataJson: string;
  staffId: number;
  staffName: string;
  createdAt: string;
}

export interface SaveHeldOrderDTO {
  id?: number;
  customerName: string;
  customerPhone: string;
  itemCount: number;
  dataJson: string;
}
