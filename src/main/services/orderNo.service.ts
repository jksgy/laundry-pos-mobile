import dayjs from 'dayjs';
import { eq } from 'drizzle-orm';
import { transaction } from '@main/db';
import { dailyCounter } from '@main/db/schema';

/**
 * 订单号与衣物编号生成服务（事务保证单机严格不重号）
 * 订单号规则：YYMMDD + 4 位当日流水，如 2612210001
 * 衣物编号规则：订单号 + "-" + 两位序号，如 2612210001-01
 */
export const orderNoService = {
  /**
   * 生成下一个唯一订单号（支持传入指定日期用于测试跨日重置）
   */
  next(dateInput?: Date | string): string {
    const dateKey = dayjs(dateInput).format('YYMMDD');
    const nextSeq = transaction((txDb) => {
      const existing = txDb
        .select()
        .from(dailyCounter)
        .where(eq(dailyCounter.date, dateKey))
        .get();

      if (!existing) {
        txDb.insert(dailyCounter).values({ date: dateKey, counter: 1 }).run();
        return 1;
      }

      const updated = existing.counter + 1;
      txDb
        .update(dailyCounter)
        .set({ counter: updated })
        .where(eq(dailyCounter.date, dateKey))
        .run();
      return updated;
    });

    return `${dateKey}${String(nextSeq).padStart(4, '0')}`;
  },

  /**
   * 在已有外部事务内生成订单号（供 OrderService.create 单事务调用）
   */
  nextInTx(
    txDb: Parameters<Parameters<typeof transaction>[0]>[0],
    dateInput?: Date | string
  ): string {
    const dateKey = dayjs(dateInput).format('YYMMDD');
    const existing = txDb
      .select()
      .from(dailyCounter)
      .where(eq(dailyCounter.date, dateKey))
      .get();

    let nextSeq = 1;
    if (!existing) {
      txDb.insert(dailyCounter).values({ date: dateKey, counter: 1 }).run();
    } else {
      nextSeq = existing.counter + 1;
      txDb
        .update(dailyCounter)
        .set({ counter: nextSeq })
        .where(eq(dailyCounter.date, dateKey))
        .run();
    }
    return `${dateKey}${String(nextSeq).padStart(4, '0')}`;
  },

  /**
   * 拼装衣物编号（1-based 序号）
   */
  formatItemNo(orderNo: string, index1Based: number): string {
    return `${orderNo}-${String(index1Based).padStart(2, '0')}`;
  }
};
