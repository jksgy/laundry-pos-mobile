import type { AuthorizedPayload, PageQuery } from './ipc';
import type { PayMethod } from './order';

export interface MemberLevelVO {
  id: number;
  name: string;
  discountRate: number; // 千分比：900=9折
  minRecharge: number; // 分
  minConsume: number; // 分
  sort: number;
}

export interface SaveMemberLevelDTO {
  id?: number;
  name: string;
  discountRate: number;
  minRecharge: number;
  minConsume: number;
  sort?: number;
}

export interface MemberVO {
  id: number;
  phone: string;
  name: string;
  pinyin: string;
  gender: 'male' | 'female' | 'unknown';
  birthday: string | null;
  address: string | null;
  levelId: number;
  levelName: string;
  discountRate: number;
  principalBalance: number;
  giftBalance: number;
  totalBalance: number;
  points: number;
  totalRecharge: number;
  totalConsume: number;
  visitCount: number;
  lastVisitAt: string | null;
  tags: string[];
  remark: string | null;
  status: 'active' | 'disabled' | 'refunded';
  createdAt: string;
}

export interface BalanceLogVO {
  id: number;
  memberId: number;
  type: string;
  principalChange: number;
  giftChange: number;
  principalBefore: number;
  giftBefore: number;
  principalAfter: number;
  giftAfter: number;
  orderId: number | null;
  rechargeId: number | null;
  staffId: number;
  staffName: string;
  remark: string | null;
  createdAt: string;
}

export interface RechargeRuleVO {
  id: number;
  name: string;
  payAmount: number;
  giftAmount: number;
  giftCardTemplateId: number | null;
  upgradeLevelId: number | null;
  sort: number;
  status: 'active' | 'disabled';
}

export interface SaveRechargeRuleDTO {
  id?: number;
  name: string;
  payAmount: number;
  giftAmount: number;
  giftCardTemplateId?: number | null;
  upgradeLevelId?: number | null;
  sort?: number;
  status?: 'active' | 'disabled';
}

export interface RechargeRecordVO {
  id: number;
  memberId: number;
  ruleId: number | null;
  payAmount: number;
  giftAmount: number;
  payMethod: Exclude<PayMethod, 'balance'>;
  staffId: number;
  staffName: string;
  status: 'completed' | 'revoked';
  revokedAt: string | null;
  revokeReason: string | null;
  createdAt: string;
}

export interface CardApplicableRule {
  categoryId: number;
  serviceTypeId?: number;
}

export interface CardTemplateVO {
  id: number;
  name: string;
  price: number;
  totalTimes: number;
  validDays: number;
  applicableRules: CardApplicableRule[];
  status: 'active' | 'disabled';
}

export interface MemberCardVO {
  id: number;
  memberId: number;
  templateId: number;
  name: string;
  applicableRules: CardApplicableRule[];
  totalTimes: number;
  remainingTimes: number;
  paidAmount: number;
  expiresAt: string | null;
  status: 'active' | 'used_up' | 'expired' | 'revoked';
  createdAt: string;
}

export interface PointsLogVO {
  id: number;
  memberId: number;
  type: 'earn' | 'redeem' | 'refund' | 'adjust';
  pointsChange: number;
  pointsAfter: number;
  orderId: number | null;
  staffId: number;
  staffName: string;
  remark: string | null;
  createdAt: string;
}

export interface MemberDetailVO extends MemberVO {
  cards: MemberCardVO[];
  recentRecharges: RechargeRecordVO[];
  recentBalanceLogs: BalanceLogVO[];
  recentPointsLogs: PointsLogVO[];
}

export interface MemberQuery extends PageQuery {
  keyword?: string;
  levelId?: number;
  status?: 'active' | 'disabled' | 'refunded';
  minBalanceFen?: number;
  maxBalanceFen?: number;
  birthdayMonth?: number; // 1-12
  inactiveDays?: number; // 超过多少天未消费
}

export interface RevokeRechargeDTO extends AuthorizedPayload {
  rechargeId: number;
  reason: string;
}

export interface CreateMemberDTO {
  phone: string;
  name: string;
  gender?: 'male' | 'female' | 'unknown';
  birthday?: string | null;
  address?: string | null;
  levelId?: number;
  tags?: string[];
  remark?: string | null;
}

export interface UpdateMemberDTO extends CreateMemberDTO {
  id: number;
}

export interface CreateRechargeDTO {
  memberId: number;
  ruleId?: number | null;
  payAmount: number;
  giftAmount: number;
  payMethod: Exclude<PayMethod, 'balance'>;
  remark?: string;
}

export interface AdjustBalanceDTO extends AuthorizedPayload {
  memberId: number;
  principalDelta: number;
  giftDelta: number;
  reason: string;
}

export interface RefundMemberCardDTO extends AuthorizedPayload {
  memberId: number;
  payMethod: Exclude<PayMethod, 'balance'>;
  reason: string;
}

export interface SaveCardTemplateDTO {
  id?: number;
  name: string;
  price: number;
  totalTimes: number;
  validDays: number;
  applicableRules: CardApplicableRule[];
  status?: 'active' | 'disabled';
}

export interface SellCardDTO {
  memberId: number;
  templateId: number;
  payMethod: Exclude<PayMethod, 'balance'>;
}

export interface MemberImportValidRow {
  rowNumber: number;
  phone: string;
  name: string;
  gender: 'male' | 'female' | 'unknown';
  birthday: string | null;
  levelId: number;
  levelName: string;
  principalFen: number;
  giftFen: number;
  remark: string | null;
}

export interface MemberImportErrorRow {
  rowNumber: number;
  phone: string;
  name: string;
  reason: string;
}

export interface MemberImportPreviewVO {
  validCount: number;
  errorCount: number;
  validRows: MemberImportValidRow[];
  errors: MemberImportErrorRow[];
}

/**
 * 次卡抵扣匹配纯函数：为待洗衣物列表推荐可用的次卡（过期、次数不足、不匹配均不可用）
 */
export function matchCardsForItems(
  items: Array<{ uid: string; categoryId: number; serviceTypeId: number }>,
  cards: MemberCardVO[],
  todayDate: string
): Record<string, { cardId: number; cardName: string }> {
  const remainingMap = new Map<number, number>();
  const validCards = cards.filter((c) => {
    if (c.status !== 'active' || c.remainingTimes <= 0) return false;
    if (c.expiresAt && c.expiresAt < todayDate) return false;
    remainingMap.set(c.id, c.remainingTimes);
    return true;
  });

  const matched: Record<string, { cardId: number; cardName: string }> = {};

  for (const item of items) {
    const found = validCards.find((card) => {
      const rem = remainingMap.get(card.id) ?? 0;
      if (rem <= 0) return false;
      if (card.applicableRules.length === 0) return true;
      return card.applicableRules.some(
        (r) => r.categoryId === item.categoryId && (!r.serviceTypeId || r.serviceTypeId === item.serviceTypeId)
      );
    });

    if (found) {
      remainingMap.set(found.id, (remainingMap.get(found.id) ?? 1) - 1);
      matched[item.uid] = { cardId: found.id, cardName: found.name };
    }
  }
  return matched;
}
