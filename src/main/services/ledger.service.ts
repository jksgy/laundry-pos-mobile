import { eq } from 'drizzle-orm';
import type { AppDatabase } from '@main/db';
import { member, memberBalanceLog } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { assertFen } from '@shared/money';

export type BalanceChangeType =
  | 'recharge'
  | 'consume'
  | 'refund'
  | 'gift'
  | 'adjust'
  | 'card_refund'
  | 'init_import'
  | 'recharge_revoke';

export interface ChangeBalanceInput {
  memberId: number;
  type: BalanceChangeType;
  /** 本金变动（分），可正可负 */
  principalChange: number;
  /** 赠送变动（分），可正可负 */
  giftChange: number;
  orderId?: number | null;
  rechargeId?: number | null;
  staffId: number;
  remark?: string | null;
}

export interface ChangeBalanceResult {
  principalBefore: number;
  giftBefore: number;
  principalAfter: number;
  giftAfter: number;
  logId: number;
}

/**
 * 会员余额账本服务（系统唯一允许修改 member.principal_balance / gift_balance 的入口）
 * 规则：
 * 1. 必须在调用方已开启的事务 txDb 内执行；
 * 2. 强制校验变更后本金与赠送余额均不可为负；
 * 3. 只允许 INSERT member_balance_log，严禁 UPDATE / DELETE 流水。
 */
export const ledgerService = {
  changeBalanceInTx(txDb: AppDatabase, input: ChangeBalanceInput): ChangeBalanceResult {
    assertFen(input.principalChange);
    assertFen(input.giftChange);

    const row = txDb.select().from(member).where(eq(member.id, input.memberId)).get();
    if (!row) {
      throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
    }

    const principalBefore = row.principalBalance;
    const giftBefore = row.giftBalance;
    const principalAfter = principalBefore + input.principalChange;
    const giftAfter = giftBefore + input.giftChange;

    if (principalAfter < 0 || giftAfter < 0) {
      throw new AppError(
        ERROR_CODES.MEMBER_002,
        `会员余额不足（当前本金 ${(principalBefore / 100).toFixed(2)} 元，赠送 ${(giftBefore / 100).toFixed(2)} 元）`
      );
    }

    const now = nowDateTime();

    txDb
      .update(member)
      .set({
        principalBalance: principalAfter,
        giftBalance: giftAfter,
        updatedAt: now
      })
      .where(eq(member.id, input.memberId))
      .run();

    const logRow = txDb
      .insert(memberBalanceLog)
      .values({
        memberId: input.memberId,
        type: input.type,
        principalChange: input.principalChange,
        giftChange: input.giftChange,
        principalBefore,
        giftBefore,
        principalAfter,
        giftAfter,
        orderId: input.orderId ?? null,
        rechargeId: input.rechargeId ?? null,
        staffId: input.staffId,
        remark: input.remark ?? null,
        createdAt: now
      })
      .returning({ id: memberBalanceLog.id })
      .get();

    return {
      principalBefore,
      giftBefore,
      principalAfter,
      giftAfter,
      logId: logRow.id
    };
  }
};
