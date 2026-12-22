import ExcelJS from 'exceljs';
import { and, asc, desc, eq, inArray, like, or, sql } from 'drizzle-orm';
import { getDb, transaction, type AppDatabase } from '@main/db';
import {
  cardTemplate,
  member,
  memberBalanceLog,
  memberCard,
  memberCardLog,
  memberLevel,
  payment,
  pointsLog,
  rechargeRecord,
  rechargeRule,
  staff
} from '@main/db/schema';
import { nowDateTime, todayDateStr } from '@main/utils/time';
import { readXlsxFirstSheetRows } from '@main/utils/xlsxReader';
import { AppError, ERROR_CODES, type PageResult } from '@shared/ipc';
import { assertFen, formatMoney, yuanToFen } from '@shared/money';
import type {
  AdjustBalanceDTO,
  BalanceLogVO,
  CardApplicableRule,
  CardTemplateVO,
  CreateMemberDTO,
  CreateRechargeDTO,
  MemberCardVO,
  MemberDetailVO,
  MemberImportErrorRow,
  MemberImportPreviewVO,
  MemberImportValidRow,
  MemberLevelVO,
  MemberQuery,
  MemberVO,
  PointsLogVO,
  RechargeRecordVO,
  RechargeRuleVO,
  RefundMemberCardDTO,
  RevokeRechargeDTO,
  SaveCardTemplateDTO,
  SaveMemberLevelDTO,
  SaveRechargeRuleDTO,
  SellCardDTO,
  UpdateMemberDTO
} from '@shared/member';
import type { PayMethod } from '@shared/order';
import { ledgerService } from './ledger.service';
import { operationLogService } from './operationLog.service';
import { settingService } from './setting.service';
import { shiftService } from './shift.service';

interface OperatorCtx {
  staffId: number;
  authorizerId?: number | null;
}

const PHONE_REGEX = /^1\d{10}$/;

function parseJsonArray<T>(raw: string | null | undefined): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function addDaysToDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function daysAgoDateTime(days: number): string {
  const dt = new Date(Date.now() - days * 86400_000);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd} 23:59:59`;
}

/**
 * 简单姓名检索索引（保留字母小写和原文，便于搜索）
 */
function buildPinyinKey(name: string): string {
  return name.trim().toLowerCase();
}

function normalizePhone(phone: string): string {
  return phone.replace(/\s+/g, '').trim();
}

function parseGender(raw: string): 'male' | 'female' | 'unknown' {
  const val = raw.trim().toLowerCase();
  if (val === '男' || val === 'male' || val === 'm') return 'male';
  if (val === '女' || val === 'female' || val === 'f') return 'female';
  return 'unknown';
}

function mapMemberRow(
  row: typeof member.$inferSelect,
  levelMap: Map<number, typeof memberLevel.$inferSelect>
): MemberVO {
  const lvl = levelMap.get(row.levelId);
  return {
    id: row.id,
    phone: row.phone,
    name: row.name,
    pinyin: row.pinyin,
    gender: (row.gender as MemberVO['gender']) || 'unknown',
    birthday: row.birthday,
    address: row.address,
    levelId: row.levelId,
    levelName: lvl?.name ?? '普通会员',
    discountRate: lvl?.discountRate ?? 1000,
    principalBalance: row.principalBalance,
    giftBalance: row.giftBalance,
    totalBalance: row.principalBalance + row.giftBalance,
    points: row.points,
    totalRecharge: row.totalRecharge,
    totalConsume: row.totalConsume,
    visitCount: row.visitCount,
    lastVisitAt: row.lastVisitAt,
    tags: parseJsonArray<string>(row.tagsJson),
    remark: row.remark,
    status: (row.status as MemberVO['status']) || 'active',
    createdAt: row.createdAt
  };
}

/**
 * 在事务内检查并自动升级会员等级（只升不降）
 */
export function checkAndUpgradeLevelInTx(
  txDb: AppDatabase,
  memberId: number,
  targetUpgradeLevelId?: number | null
): void {
  const row = txDb.select().from(member).where(eq(member.id, memberId)).get();
  if (!row) return;

  const levels = txDb.select().from(memberLevel).orderBy(asc(memberLevel.sort), asc(memberLevel.id)).all();
  if (levels.length === 0) return;

  const currentIdx = levels.findIndex((l) => l.id === row.levelId);
  let bestIdx = currentIdx >= 0 ? currentIdx : 0;

  // 若充值规则指定了升级等级，且高于当前等级
  if (targetUpgradeLevelId) {
    const targetIdx = levels.findIndex((l) => l.id === targetUpgradeLevelId);
    if (targetIdx > bestIdx) {
      bestIdx = targetIdx;
    }
  }

  // 按累计充值 / 累计消费门槛自动升级
  for (let i = bestIdx + 1; i < levels.length; i++) {
    const lvl = levels[i];
    const hitRecharge = lvl.minRecharge > 0 && row.totalRecharge >= lvl.minRecharge;
    const hitConsume = lvl.minConsume > 0 && row.totalConsume >= lvl.minConsume;
    if (hitRecharge || hitConsume) {
      bestIdx = i;
    }
  }

  const bestLevel = levels[bestIdx];
  if (bestLevel && bestLevel.id !== row.levelId) {
    txDb
      .update(member)
      .set({ levelId: bestLevel.id, updatedAt: nowDateTime() })
      .where(eq(member.id, memberId))
      .run();
  }
}

/**
 * 在事务内变更会员积分并写积分流水
 */
export function changePointsInTx(
  txDb: AppDatabase,
  input: {
    memberId: number;
    type: 'earn' | 'redeem' | 'refund' | 'adjust';
    pointsChange: number;
    orderId?: number | null;
    staffId: number;
    remark?: string | null;
  }
): number {
  if (!Number.isInteger(input.pointsChange)) {
    throw new AppError(ERROR_CODES.SYS_002, '积分变动必须为整数');
  }
  const row = txDb.select().from(member).where(eq(member.id, input.memberId)).get();
  if (!row) {
    throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
  }
  const nextPoints = row.points + input.pointsChange;
  if (nextPoints < 0) {
    throw new AppError(ERROR_CODES.MEMBER_002, `会员积分不足（当前可用 ${row.points} 积分）`);
  }

  const now = nowDateTime();
  txDb
    .update(member)
    .set({ points: nextPoints, updatedAt: now })
    .where(eq(member.id, input.memberId))
    .run();

  txDb
    .insert(pointsLog)
    .values({
      memberId: input.memberId,
      type: input.type,
      pointsChange: input.pointsChange,
      pointsAfter: nextPoints,
      orderId: input.orderId ?? null,
      staffId: input.staffId,
      remark: input.remark ?? null,
      createdAt: now
    })
    .run();

  return nextPoints;
}

/**
 * 在事务内向会员发放一张次卡（售卡或充值赠送复用）
 */
function issueCardInTx(
  txDb: AppDatabase,
  params: {
    memberId: number;
    templateId: number;
    paidAmount: number;
    staffId: number;
    remark: string;
  }
): number {
  const tpl = txDb.select().from(cardTemplate).where(eq(cardTemplate.id, params.templateId)).get();
  if (!tpl) {
    throw new AppError(ERROR_CODES.SYS_002, '次卡模板不存在');
  }
  const now = nowDateTime();
  const expiresAt = tpl.validDays > 0 ? addDaysToDate(todayDateStr(), tpl.validDays) : null;

  const inserted = txDb
    .insert(memberCard)
    .values({
      memberId: params.memberId,
      templateId: tpl.id,
      name: tpl.name,
      applicableRulesJson: tpl.applicableRulesJson,
      totalTimes: tpl.totalTimes,
      remainingTimes: tpl.totalTimes,
      paidAmount: params.paidAmount,
      expiresAt,
      status: 'active',
      createdAt: now
    })
    .returning({ id: memberCard.id })
    .get();

  txDb
    .insert(memberCardLog)
    .values({
      memberCardId: inserted.id,
      orderId: null,
      orderItemId: null,
      timesChange: tpl.totalTimes,
      remainingAfter: tpl.totalTimes,
      staffId: params.staffId,
      remark: params.remark,
      createdAt: now
    })
    .run();

  return inserted.id;
}

/**
 * 启动时初始化默认会员等级与充值规则（幂等）
 */
export function seedDefaultMemberRulesIfNeeded(): { seeded: boolean } {
  const db = getDb();
  const existing = db.select({ count: sql<number>`count(*)` }).from(memberLevel).get();
  if ((existing?.count ?? 0) > 0) {
    return { seeded: false };
  }

  transaction((txDb) => {
    const l1 = txDb
      .insert(memberLevel)
      .values({ name: '普通会员', discountRate: 1000, minRecharge: 0, minConsume: 0, sort: 1 })
      .returning()
      .get();
    const l2 = txDb
      .insert(memberLevel)
      .values({ name: '银卡会员', discountRate: 950, minRecharge: 50000, minConsume: 50000, sort: 2 })
      .returning()
      .get();
    const l3 = txDb
      .insert(memberLevel)
      .values({ name: '金卡会员', discountRate: 900, minRecharge: 100000, minConsume: 100000, sort: 3 })
      .returning()
      .get();
    const l4 = txDb
      .insert(memberLevel)
      .values({ name: '钻石会员', discountRate: 850, minRecharge: 200000, minConsume: 200000, sort: 4 })
      .returning()
      .get();

    txDb
      .insert(rechargeRule)
      .values([
        {
          name: '充 500 送 50（升银卡）',
          payAmount: 50000,
          giftAmount: 5000,
          upgradeLevelId: l2.id,
          sort: 1,
          status: 'active'
        },
        {
          name: '充 1000 送 150（升金卡）',
          payAmount: 100000,
          giftAmount: 15000,
          upgradeLevelId: l3.id,
          sort: 2,
          status: 'active'
        },
        {
          name: '充 2000 送 400（升钻石）',
          payAmount: 200000,
          giftAmount: 40000,
          upgradeLevelId: l4.id,
          sort: 3,
          status: 'active'
        }
      ])
      .run();

    void l1;
  });

  return { seeded: true };
}

export const memberService = {
  // ==================== 会员等级 ====================

  listLevels(): MemberLevelVO[] {
    const db = getDb();
    return db
      .select()
      .from(memberLevel)
      .orderBy(asc(memberLevel.sort), asc(memberLevel.id))
      .all();
  },

  saveLevel(dto: SaveMemberLevelDTO, ctx: OperatorCtx): MemberLevelVO {
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '等级名称不能为空');
    if (!Number.isInteger(dto.discountRate) || dto.discountRate < 100 || dto.discountRate > 1000) {
      throw new AppError(ERROR_CODES.SYS_002, '折扣率需在 100（1折）至 1000（不打折）之间');
    }
    assertFen(dto.minRecharge);
    assertFen(dto.minConsume);

    const db = getDb();
    const row = dto.id
      ? db
          .update(memberLevel)
          .set({
            name,
            discountRate: dto.discountRate,
            minRecharge: dto.minRecharge,
            minConsume: dto.minConsume,
            sort: dto.sort ?? 0
          })
          .where(eq(memberLevel.id, dto.id))
          .returning()
          .get()
      : db
          .insert(memberLevel)
          .values({
            name,
            discountRate: dto.discountRate,
            minRecharge: dto.minRecharge,
            minConsume: dto.minConsume,
            sort: dto.sort ?? 0
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'MEMBER_LEVEL_SAVE',
      targetType: 'member_level',
      targetId: String(row.id),
      after: row,
      remark: `保存会员等级：${row.name}`
    });
    return row;
  },

  // ==================== 充值规则 ====================

  listRechargeRules(includeDisabled = false): RechargeRuleVO[] {
    const db = getDb();
    const rows = includeDisabled
      ? db.select().from(rechargeRule).orderBy(asc(rechargeRule.sort), asc(rechargeRule.id)).all()
      : db
          .select()
          .from(rechargeRule)
          .where(eq(rechargeRule.status, 'active'))
          .orderBy(asc(rechargeRule.sort), asc(rechargeRule.id))
          .all();

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      payAmount: r.payAmount,
      giftAmount: r.giftAmount,
      giftCardTemplateId: r.giftCardTemplateId,
      upgradeLevelId: r.upgradeLevelId,
      sort: r.sort,
      status: r.status === 'disabled' ? 'disabled' : 'active'
    }));
  },

  saveRechargeRule(dto: SaveRechargeRuleDTO, ctx: OperatorCtx): RechargeRuleVO {
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '规则名称不能为空');
    assertFen(dto.payAmount);
    assertFen(dto.giftAmount);
    if (dto.payAmount <= 0) throw new AppError(ERROR_CODES.SYS_002, '实充金额必须大于 0');
    if (dto.giftAmount < 0) throw new AppError(ERROR_CODES.SYS_002, '赠送金额不能为负数');

    const db = getDb();
    const row = dto.id
      ? db
          .update(rechargeRule)
          .set({
            name,
            payAmount: dto.payAmount,
            giftAmount: dto.giftAmount,
            giftCardTemplateId: dto.giftCardTemplateId ?? null,
            upgradeLevelId: dto.upgradeLevelId ?? null,
            sort: dto.sort ?? 0,
            status: dto.status ?? 'active'
          })
          .where(eq(rechargeRule.id, dto.id))
          .returning()
          .get()
      : db
          .insert(rechargeRule)
          .values({
            name,
            payAmount: dto.payAmount,
            giftAmount: dto.giftAmount,
            giftCardTemplateId: dto.giftCardTemplateId ?? null,
            upgradeLevelId: dto.upgradeLevelId ?? null,
            sort: dto.sort ?? 0,
            status: dto.status ?? 'active'
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'RECHARGE_RULE_SAVE',
      targetType: 'recharge_rule',
      targetId: String(row.id),
      after: row,
      remark: `保存充值规则：${row.name}`
    });

    return {
      id: row.id,
      name: row.name,
      payAmount: row.payAmount,
      giftAmount: row.giftAmount,
      giftCardTemplateId: row.giftCardTemplateId,
      upgradeLevelId: row.upgradeLevelId,
      sort: row.sort,
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  // ==================== 次卡模板 ====================

  listCardTemplates(includeDisabled = false): CardTemplateVO[] {
    const db = getDb();
    const rows = includeDisabled
      ? db.select().from(cardTemplate).orderBy(desc(cardTemplate.id)).all()
      : db
          .select()
          .from(cardTemplate)
          .where(eq(cardTemplate.status, 'active'))
          .orderBy(desc(cardTemplate.id))
          .all();

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      price: r.price,
      totalTimes: r.totalTimes,
      validDays: r.validDays,
      applicableRules: parseJsonArray<CardApplicableRule>(r.applicableRulesJson),
      status: r.status === 'disabled' ? 'disabled' : 'active'
    }));
  },

  saveCardTemplate(dto: SaveCardTemplateDTO, ctx: OperatorCtx): CardTemplateVO {
    const name = dto.name.trim();
    if (!name) throw new AppError(ERROR_CODES.SYS_002, '次卡名称不能为空');
    assertFen(dto.price);
    if (dto.price < 0) throw new AppError(ERROR_CODES.SYS_002, '售价不能为负数');
    if (!Number.isInteger(dto.totalTimes) || dto.totalTimes <= 0) {
      throw new AppError(ERROR_CODES.SYS_002, '总次数必须为正整数');
    }
    if (!Number.isInteger(dto.validDays) || dto.validDays < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '有效期天数不能为负数（0 表示永久有效）');
    }

    const db = getDb();
    const now = nowDateTime();
    const row = dto.id
      ? db
          .update(cardTemplate)
          .set({
            name,
            price: dto.price,
            totalTimes: dto.totalTimes,
            validDays: dto.validDays,
            applicableRulesJson: JSON.stringify(dto.applicableRules ?? []),
            status: dto.status ?? 'active'
          })
          .where(eq(cardTemplate.id, dto.id))
          .returning()
          .get()
      : db
          .insert(cardTemplate)
          .values({
            name,
            price: dto.price,
            totalTimes: dto.totalTimes,
            validDays: dto.validDays,
            applicableRulesJson: JSON.stringify(dto.applicableRules ?? []),
            status: dto.status ?? 'active',
            createdAt: now
          })
          .returning()
          .get();

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'CARD_TEMPLATE_SAVE',
      targetType: 'card_template',
      targetId: String(row.id),
      after: row,
      remark: `保存次卡模板：${row.name}`
    });

    return {
      id: row.id,
      name: row.name,
      price: row.price,
      totalTimes: row.totalTimes,
      validDays: row.validDays,
      applicableRules: parseJsonArray<CardApplicableRule>(row.applicableRulesJson),
      status: row.status === 'disabled' ? 'disabled' : 'active'
    };
  },

  // ==================== 会员档案 CRUD 与查询 ====================

  create(dto: CreateMemberDTO, ctx: OperatorCtx): MemberVO {
    const phone = normalizePhone(dto.phone);
    if (!PHONE_REGEX.test(phone)) {
      throw new AppError(ERROR_CODES.SYS_002, '请输入正确的 11 位手机号码');
    }
    const name = dto.name.trim();
    if (!name) {
      throw new AppError(ERROR_CODES.SYS_002, '会员姓名不能为空');
    }

    const db = getDb();
    const exists = db.select({ id: member.id }).from(member).where(eq(member.phone, phone)).get();
    if (exists) {
      throw new AppError(ERROR_CODES.MEMBER_005, `手机号 ${phone} 已注册为会员`);
    }

    const levels = db.select().from(memberLevel).orderBy(asc(memberLevel.sort), asc(memberLevel.id)).all();
    const defaultLevel = levels[0];
    if (!defaultLevel) {
      throw new AppError(ERROR_CODES.SYS_001, '尚未配置会员等级');
    }
    const levelId = dto.levelId && levels.some((l) => l.id === dto.levelId) ? dto.levelId : defaultLevel.id;

    const now = nowDateTime();
    const row = db
      .insert(member)
      .values({
        phone,
        name,
        pinyin: buildPinyinKey(name),
        gender: dto.gender ?? 'unknown',
        birthday: dto.birthday?.trim() || null,
        address: dto.address?.trim() || null,
        levelId,
        tagsJson: JSON.stringify(dto.tags ?? []),
        remark: dto.remark?.trim() || null,
        status: 'active',
        createdBy: ctx.staffId,
        createdAt: now,
        updatedAt: now
      })
      .returning()
      .get();

    operationLogService.log({
      staffId: ctx.staffId,
      action: 'MEMBER_CREATE',
      targetType: 'member',
      targetId: String(row.id),
      after: { id: row.id, phone: row.phone, name: row.name, levelId: row.levelId },
      remark: `新建会员：${row.name}（${row.phone}）`
    });

    const levelMap = new Map(levels.map((l) => [l.id, l]));
    return mapMemberRow(row, levelMap);
  },

  update(dto: UpdateMemberDTO, ctx: OperatorCtx): MemberVO {
    const phone = normalizePhone(dto.phone);
    if (!PHONE_REGEX.test(phone)) {
      throw new AppError(ERROR_CODES.SYS_002, '请输入正确的 11 位手机号码');
    }
    const name = dto.name.trim();
    if (!name) {
      throw new AppError(ERROR_CODES.SYS_002, '会员姓名不能为空');
    }

    const db = getDb();
    const existing = db.select().from(member).where(eq(member.id, dto.id)).get();
    if (!existing) {
      throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
    }

    const dup = db
      .select({ id: member.id })
      .from(member)
      .where(and(eq(member.phone, phone), sql`${member.id} != ${dto.id}`))
      .get();
    if (dup) {
      throw new AppError(ERROR_CODES.MEMBER_005, `手机号 ${phone} 已被其他会员使用`);
    }

    const row = db
      .update(member)
      .set({
        phone,
        name,
        pinyin: buildPinyinKey(name),
        gender: dto.gender ?? existing.gender,
        birthday: dto.birthday?.trim() || null,
        address: dto.address?.trim() || null,
        levelId: dto.levelId ?? existing.levelId,
        tagsJson: JSON.stringify(dto.tags ?? parseJsonArray(existing.tagsJson)),
        remark: dto.remark?.trim() || null,
        updatedAt: nowDateTime()
      })
      .where(eq(member.id, dto.id))
      .returning()
      .get();

    operationLogService.log({
      staffId: ctx.staffId,
      action: 'MEMBER_UPDATE',
      targetType: 'member',
      targetId: String(row.id),
      before: { phone: existing.phone, name: existing.name, levelId: existing.levelId },
      after: { phone: row.phone, name: row.name, levelId: row.levelId },
      remark: `修改会员资料：${row.name}（${row.phone}）`
    });

    const levels = db.select().from(memberLevel).all();
    return mapMemberRow(row, new Map(levels.map((l) => [l.id, l])));
  },

  searchQuick(keyword: string, limit = 10): MemberVO[] {
    const kw = keyword.trim();
    if (!kw) return [];
    const db = getDb();
    const pattern = `%${kw}%`;
    const rows = db
      .select()
      .from(member)
      .where(
        and(
          eq(member.status, 'active'),
          or(
            like(member.phone, pattern),
            like(member.name, pattern),
            like(member.pinyin, `%${kw.toLowerCase()}%`)
          )
        )
      )
      .orderBy(desc(member.lastVisitAt), desc(member.id))
      .limit(limit)
      .all();

    const levels = db.select().from(memberLevel).all();
    const levelMap = new Map(levels.map((l) => [l.id, l]));
    return rows.map((r) => mapMemberRow(r, levelMap));
  },

  list(query: MemberQuery): PageResult<MemberVO> {
    const db = getDb();
    const page = Math.max(1, query.page || 1);
    const pageSize = Math.min(100, Math.max(1, query.pageSize || 20));
    const offset = (page - 1) * pageSize;

    const conditions = [];
    if (query.keyword?.trim()) {
      const kw = query.keyword.trim();
      conditions.push(
        or(
          like(member.phone, `%${kw}%`),
          like(member.name, `%${kw}%`),
          like(member.pinyin, `%${kw.toLowerCase()}%`)
        )
      );
    }
    if (query.levelId) {
      conditions.push(eq(member.levelId, query.levelId));
    }
    if (query.status) {
      conditions.push(eq(member.status, query.status));
    }
    if (query.minBalanceFen !== undefined && query.minBalanceFen !== null) {
      conditions.push(sql`(${member.principalBalance} + ${member.giftBalance}) >= ${query.minBalanceFen}`);
    }
    if (query.maxBalanceFen !== undefined && query.maxBalanceFen !== null) {
      conditions.push(sql`(${member.principalBalance} + ${member.giftBalance}) <= ${query.maxBalanceFen}`);
    }
    if (query.birthdayMonth && query.birthdayMonth >= 1 && query.birthdayMonth <= 12) {
      const mm = String(query.birthdayMonth).padStart(2, '0');
      conditions.push(or(like(member.birthday, `%-${mm}-%`), like(member.birthday, `${mm}-%`)));
    }
    if (query.inactiveDays && query.inactiveDays > 0) {
      const threshold = daysAgoDateTime(query.inactiveDays);
      conditions.push(
        or(sql`${member.lastVisitAt} IS NULL`, sql`${member.lastVisitAt} < ${threshold}`)
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const totalRow = db
      .select({ count: sql<number>`count(*)` })
      .from(member)
      .where(whereClause)
      .get();

    const rows = db
      .select()
      .from(member)
      .where(whereClause)
      .orderBy(desc(member.id))
      .limit(pageSize)
      .offset(offset)
      .all();

    const levels = db.select().from(memberLevel).all();
    const levelMap = new Map(levels.map((l) => [l.id, l]));

    return {
      items: rows.map((r) => mapMemberRow(r, levelMap)),
      total: totalRow?.count ?? 0,
      page,
      pageSize
    };
  },

  detail(memberId: number): MemberDetailVO {
    const db = getDb();
    const row = db.select().from(member).where(eq(member.id, memberId)).get();
    if (!row) {
      throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
    }

    const levels = db.select().from(memberLevel).all();
    const levelMap = new Map(levels.map((l) => [l.id, l]));
    const staffRows = db.select({ id: staff.id, name: staff.name }).from(staff).all();
    const staffMap = new Map(staffRows.map((s) => [s.id, s.name]));

    const today = todayDateStr();
    const cardRows = db
      .select()
      .from(memberCard)
      .where(eq(memberCard.memberId, memberId))
      .orderBy(desc(memberCard.id))
      .all();

    const cards: MemberCardVO[] = cardRows.map((c) => {
      let status = c.status as MemberCardVO['status'];
      if (status === 'active' && c.expiresAt && c.expiresAt < today) {
        status = 'expired';
      }
      return {
        id: c.id,
        memberId: c.memberId,
        templateId: c.templateId,
        name: c.name,
        applicableRules: parseJsonArray<CardApplicableRule>(c.applicableRulesJson),
        totalTimes: c.totalTimes,
        remainingTimes: c.remainingTimes,
        paidAmount: c.paidAmount,
        expiresAt: c.expiresAt,
        status,
        createdAt: c.createdAt
      };
    });

    const rechargeRows = db
      .select()
      .from(rechargeRecord)
      .where(eq(rechargeRecord.memberId, memberId))
      .orderBy(desc(rechargeRecord.id))
      .limit(30)
      .all();

    const recentRecharges: RechargeRecordVO[] = rechargeRows.map((r) => ({
      id: r.id,
      memberId: r.memberId,
      ruleId: r.ruleId,
      payAmount: r.payAmount,
      giftAmount: r.giftAmount,
      payMethod: r.payMethod as Exclude<PayMethod, 'balance'>,
      staffId: r.staffId,
      staffName: staffMap.get(r.staffId) ?? '未知',
      status: r.status === 'revoked' ? 'revoked' : 'completed',
      revokedAt: r.revokedAt,
      revokeReason: r.revokeReason,
      createdAt: r.createdAt
    }));

    const balRows = db
      .select()
      .from(memberBalanceLog)
      .where(eq(memberBalanceLog.memberId, memberId))
      .orderBy(desc(memberBalanceLog.id))
      .limit(50)
      .all();

    const recentBalanceLogs: BalanceLogVO[] = balRows.map((b) => ({
      id: b.id,
      memberId: b.memberId,
      type: b.type,
      principalChange: b.principalChange,
      giftChange: b.giftChange,
      principalBefore: b.principalBefore,
      giftBefore: b.giftBefore,
      principalAfter: b.principalAfter,
      giftAfter: b.giftAfter,
      orderId: b.orderId,
      rechargeId: b.rechargeId,
      staffId: b.staffId,
      staffName: staffMap.get(b.staffId) ?? '未知',
      remark: b.remark,
      createdAt: b.createdAt
    }));

    const ptsRows = db
      .select()
      .from(pointsLog)
      .where(eq(pointsLog.memberId, memberId))
      .orderBy(desc(pointsLog.id))
      .limit(30)
      .all();

    const recentPointsLogs: PointsLogVO[] = ptsRows.map((p) => ({
      id: p.id,
      memberId: p.memberId,
      type: p.type as PointsLogVO['type'],
      pointsChange: p.pointsChange,
      pointsAfter: p.pointsAfter,
      orderId: p.orderId,
      staffId: p.staffId,
      staffName: staffMap.get(p.staffId) ?? '未知',
      remark: p.remark,
      createdAt: p.createdAt
    }));

    return {
      ...mapMemberRow(row, levelMap),
      cards,
      recentRecharges,
      recentBalanceLogs,
      recentPointsLogs
    };
  },

  // ==================== 储值充值 & 撤销 ====================

  recharge(dto: CreateRechargeDTO, ctx: OperatorCtx): MemberDetailVO {
    assertFen(dto.payAmount);
    assertFen(dto.giftAmount);
    if (dto.payAmount <= 0) {
      throw new AppError(ERROR_CODES.SYS_002, '实充金额必须大于 0');
    }
    if (dto.giftAmount < 0) {
      throw new AppError(ERROR_CODES.SYS_002, '赠送金额不能为负数');
    }

    const now = nowDateTime();
    let rechargeId = 0;

    transaction((txDb) => {
      const m = txDb.select().from(member).where(eq(member.id, dto.memberId)).get();
      if (!m) throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
      if (m.status !== 'active') throw new AppError(ERROR_CODES.SYS_002, '当前会员状态不可充值');

      let rule: typeof rechargeRule.$inferSelect | undefined;
      if (dto.ruleId) {
        rule = txDb.select().from(rechargeRule).where(eq(rechargeRule.id, dto.ruleId)).get();
      }

      const rec = txDb
        .insert(rechargeRecord)
        .values({
          memberId: dto.memberId,
          ruleId: dto.ruleId ?? null,
          payAmount: dto.payAmount,
          giftAmount: dto.giftAmount,
          payMethod: dto.payMethod,
          staffId: ctx.staffId,
          status: 'completed',
          createdAt: now
        })
        .returning()
        .get();
      rechargeId = rec.id;

      // 写入收款流水
      txDb
        .insert(payment)
        .values({
          orderId: null,
          bizType: 'recharge',
          payMethod: dto.payMethod,
          amount: dto.payAmount,
          direction: 'in',
          balancePrincipal: 0,
          balanceGift: 0,
          staffId: ctx.staffId,
          shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
          remark: `会员储值充值（${m.name}，实充 ${formatMoney(dto.payAmount)} 送 ${formatMoney(dto.giftAmount)}）`,
          createdAt: now
        })
        .run();

      // 通过账本唯一入口入账
      ledgerService.changeBalanceInTx(txDb, {
        memberId: dto.memberId,
        type: 'recharge',
        principalChange: dto.payAmount,
        giftChange: dto.giftAmount,
        rechargeId: rec.id,
        staffId: ctx.staffId,
        remark: dto.remark?.trim() || (rule ? `充值活动：${rule.name}` : '会员储值充值')
      });

      // 累加累计充值
      txDb
        .update(member)
        .set({
          totalRecharge: m.totalRecharge + dto.payAmount,
          updatedAt: now
        })
        .where(eq(member.id, dto.memberId))
        .run();

      // 若规则赠送次卡，自动发放
      if (rule?.giftCardTemplateId) {
        issueCardInTx(txDb, {
          memberId: dto.memberId,
          templateId: rule.giftCardTemplateId,
          paidAmount: 0,
          staffId: ctx.staffId,
          remark: `充值活动「${rule.name}」赠送次卡`
        });
      }

      // 检查等级自动升级
      checkAndUpgradeLevelInTx(txDb, dto.memberId, rule?.upgradeLevelId);
    });

    operationLogService.log({
      staffId: ctx.staffId,
      action: 'MEMBER_RECHARGE',
      targetType: 'member',
      targetId: String(dto.memberId),
      after: { rechargeId, payAmount: dto.payAmount, giftAmount: dto.giftAmount, payMethod: dto.payMethod },
      remark: `会员充值：实充 ${formatMoney(dto.payAmount)}，赠送 ${formatMoney(dto.giftAmount)}`
    });

    return this.detail(dto.memberId);
  },

  revokeRecharge(dto: RevokeRechargeDTO, ctx: OperatorCtx): MemberDetailVO {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '撤销充值必须填写原因');
    }

    const now = nowDateTime();
    let memberId = 0;

    transaction((txDb) => {
      const rec = txDb.select().from(rechargeRecord).where(eq(rechargeRecord.id, dto.rechargeId)).get();
      if (!rec) {
        throw new AppError(ERROR_CODES.SYS_002, '充值记录不存在');
      }
      if (rec.status === 'revoked') {
        throw new AppError(ERROR_CODES.SYS_002, '该充值记录已被撤销，请勿重复操作');
      }
      memberId = rec.memberId;

      const m = txDb.select().from(member).where(eq(member.id, rec.memberId)).get();
      if (!m) throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');

      // 校验余额是否足够扣回（已消费则不允许撤销）
      if (m.principalBalance < rec.payAmount || m.giftBalance < rec.giftAmount) {
        throw new AppError(
          ERROR_CODES.MEMBER_002,
          '该笔充值金额已被部分消费，当前本金或赠送余额不足以扣回，无法撤销充值'
        );
      }

      txDb
        .update(rechargeRecord)
        .set({
          status: 'revoked',
          revokedAt: now,
          revokeReason: reason
        })
        .where(eq(rechargeRecord.id, rec.id))
        .run();

      ledgerService.changeBalanceInTx(txDb, {
        memberId: rec.memberId,
        type: 'recharge_revoke',
        principalChange: -rec.payAmount,
        giftChange: -rec.giftAmount,
        rechargeId: rec.id,
        staffId: ctx.staffId,
        remark: `充值撤销：${reason}`
      });

      txDb
        .update(member)
        .set({
          totalRecharge: Math.max(0, m.totalRecharge - rec.payAmount),
          updatedAt: now
        })
        .where(eq(member.id, rec.memberId))
        .run();

      txDb
        .insert(payment)
        .values({
          orderId: null,
          bizType: 'recharge',
          payMethod: rec.payMethod,
          amount: rec.payAmount,
          direction: 'out',
          balancePrincipal: 0,
          balanceGift: 0,
          staffId: ctx.staffId,
          shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
          remark: `充值撤销退款（${m.name}）：${reason}`,
          createdAt: now
        })
        .run();
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'MEMBER_RECHARGE_REVOKE',
      targetType: 'member',
      targetId: String(memberId),
      after: { rechargeId: dto.rechargeId, reason },
      remark: `撤销充值记录 #${dto.rechargeId}：${reason}`
    });

    return this.detail(memberId);
  },

  // ==================== 售卡 ====================

  sellCard(dto: SellCardDTO, ctx: OperatorCtx): MemberDetailVO {
    const now = nowDateTime();
    let cardName = '';
    let priceFen = 0;

    transaction((txDb) => {
      const m = txDb.select().from(member).where(eq(member.id, dto.memberId)).get();
      if (!m) throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
      if (m.status !== 'active') throw new AppError(ERROR_CODES.SYS_002, '当前会员状态不可办理次卡');

      const tpl = txDb.select().from(cardTemplate).where(eq(cardTemplate.id, dto.templateId)).get();
      if (!tpl || tpl.status !== 'active') {
        throw new AppError(ERROR_CODES.SYS_002, '次卡模板不存在或已停用');
      }
      cardName = tpl.name;
      priceFen = tpl.price;

      issueCardInTx(txDb, {
        memberId: dto.memberId,
        templateId: dto.templateId,
        paidAmount: tpl.price,
        staffId: ctx.staffId,
        remark: `购买次卡：${tpl.name}`
      });

      if (tpl.price > 0) {
        txDb
          .insert(payment)
          .values({
            orderId: null,
            bizType: 'card_sale',
            payMethod: dto.payMethod,
            amount: tpl.price,
            direction: 'in',
            balancePrincipal: 0,
            balanceGift: 0,
            staffId: ctx.staffId,
            shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
            remark: `会员办理次卡：${m.name} - ${tpl.name}`,
            createdAt: now
          })
          .run();
      }
    });

    operationLogService.log({
      staffId: ctx.staffId,
      action: 'MEMBER_CARD_SELL',
      targetType: 'member',
      targetId: String(dto.memberId),
      after: { templateId: dto.templateId, cardName, priceFen, payMethod: dto.payMethod },
      remark: `会员办卡：${cardName}（${formatMoney(priceFen)}）`
    });

    return this.detail(dto.memberId);
  },

  // ==================== 手动调整余额 & 退卡 ====================

  adjustBalance(dto: AdjustBalanceDTO, ctx: OperatorCtx): MemberDetailVO {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '手动调整余额必须填写原因');
    }
    if (dto.principalDelta === 0 && dto.giftDelta === 0) {
      throw new AppError(ERROR_CODES.SYS_002, '本金与赠送调整金额不能同时为 0');
    }

    transaction((txDb) => {
      ledgerService.changeBalanceInTx(txDb, {
        memberId: dto.memberId,
        type: 'adjust',
        principalChange: dto.principalDelta,
        giftChange: dto.giftDelta,
        staffId: ctx.staffId,
        remark: `手动调账：${reason}`
      });
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'MEMBER_BALANCE_ADJUST',
      targetType: 'member',
      targetId: String(dto.memberId),
      after: { principalDelta: dto.principalDelta, giftDelta: dto.giftDelta, reason },
      remark: `手动调整余额（本金 ${dto.principalDelta} 分，赠送 ${dto.giftDelta} 分）：${reason}`
    });

    return this.detail(dto.memberId);
  },

  refundMemberCard(dto: RefundMemberCardDTO, ctx: OperatorCtx): { detail: MemberDetailVO; refundedFen: number } {
    const reason = dto.reason.trim();
    if (!reason) {
      throw new AppError(ERROR_CODES.SYS_002, '会员退卡必须填写原因');
    }

    const rule = settingService.get('cardRefundRule');
    const now = nowDateTime();
    let refundedFen = 0;

    transaction((txDb) => {
      const m = txDb.select().from(member).where(eq(member.id, dto.memberId)).get();
      if (!m) throw new AppError(ERROR_CODES.MEMBER_001, '会员不存在');
      if (m.status === 'refunded') {
        throw new AppError(ERROR_CODES.SYS_002, '该会员已退卡，请勿重复操作');
      }

      refundedFen = rule === 'all' ? m.principalBalance + m.giftBalance : m.principalBalance;

      if (m.principalBalance > 0 || m.giftBalance > 0) {
        ledgerService.changeBalanceInTx(txDb, {
          memberId: m.id,
          type: 'card_refund',
          principalChange: -m.principalBalance,
          giftChange: -m.giftBalance,
          staffId: ctx.staffId,
          remark: `会员退卡（规则:${rule === 'all' ? '全退' : '仅退本金'}，实退 ${formatMoney(refundedFen)}）：${reason}`
        });
      }

      txDb
        .update(member)
        .set({ status: 'refunded', updatedAt: now })
        .where(eq(member.id, m.id))
        .run();

      if (refundedFen > 0) {
        txDb
          .insert(payment)
          .values({
            orderId: null,
            bizType: 'card_refund',
            payMethod: dto.payMethod,
            amount: refundedFen,
            direction: 'out',
            balancePrincipal: 0,
            balanceGift: 0,
            staffId: ctx.staffId,
            shiftId: shiftService.getOpenShiftIdInTx(txDb, ctx.staffId),
            remark: `会员退卡退款（${m.name}）：${reason}`,
            createdAt: now
          })
          .run();
      }
    });

    operationLogService.log({
      staffId: ctx.staffId,
      authorizerId: ctx.authorizerId,
      action: 'MEMBER_CARD_REFUND',
      targetType: 'member',
      targetId: String(dto.memberId),
      after: { refundedFen, payMethod: dto.payMethod, rule, reason },
      remark: `会员退卡，实退 ${formatMoney(refundedFen)}：${reason}`
    });

    return { detail: this.detail(dto.memberId), refundedFen };
  },

  // ==================== 老会员 Excel 模板 / 预览 / 导入 / 导出 ====================

  async exportMemberImportTemplate(filePath: string): Promise<void> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('老会员导入模板');
    ws.columns = [
      { header: '手机号(必填11位)', key: 'phone', width: 18 },
      { header: '姓名(必填)', key: 'name', width: 14 },
      { header: '性别(男/女/未知)', key: 'gender', width: 14 },
      { header: '生日(YYYY-MM-DD)', key: 'birthday', width: 16 },
      { header: '会员等级(留空默认普通会员)', key: 'levelName', width: 22 },
      { header: '期初本金余额(元)', key: 'principalYuan', width: 18 },
      { header: '期初赠送余额(元)', key: 'giftYuan', width: 18 },
      { header: '备注', key: 'remark', width: 24 }
    ];
    ws.getRow(1).font = { bold: true };
    ws.addRow({
      phone: '13800138001',
      name: '张女士',
      gender: '女',
      birthday: '1988-05-12',
      levelName: '金卡会员',
      principalYuan: 500,
      giftYuan: 50,
      remark: '老系统迁移'
    });
    ws.addRow({
      phone: '13900139002',
      name: '李先生',
      gender: '男',
      birthday: '',
      levelName: '普通会员',
      principalYuan: 120.5,
      giftYuan: 0,
      remark: ''
    });
    await wb.xlsx.writeFile(filePath);
  },

  previewMembersExcel(filePath: string): MemberImportPreviewVO {
    const rawRows = readXlsxFirstSheetRows(filePath);
    const db = getDb();
    const levels = db.select().from(memberLevel).orderBy(asc(memberLevel.sort), asc(memberLevel.id)).all();
    const defaultLevel = levels[0];
    if (!defaultLevel) {
      throw new AppError(ERROR_CODES.SYS_001, '尚未初始化会员等级');
    }
    const levelByName = new Map(levels.map((l) => [l.name.trim(), l]));

    const existingPhones = new Set(
      db.select({ phone: member.phone }).from(member).all().map((m) => m.phone)
    );
    const seenInFile = new Set<string>();

    const validRows: MemberImportValidRow[] = [];
    const errors: MemberImportErrorRow[] = [];

    for (const row of rawRows) {
      if (row.rowNumber === 1) continue; // 跳过表头
      const vals = row.values.map((v) => String(v ?? '').trim());
      if (vals.every((v) => v === '')) continue;

      const phone = normalizePhone(vals[0] || '');
      const name = vals[1] || '';
      const gender = parseGender(vals[2] || '');
      const birthday = vals[3] || null;
      const levelNameInput = vals[4] || '';
      const principalStr = vals[5] || '0';
      const giftStr = vals[6] || '0';
      const remark = vals[7] || null;

      if (!PHONE_REGEX.test(phone)) {
        errors.push({ rowNumber: row.rowNumber, phone, name, reason: '手机号格式错误（需为 11 位数字）' });
        continue;
      }
      if (!name) {
        errors.push({ rowNumber: row.rowNumber, phone, name, reason: '姓名不能为空' });
        continue;
      }
      if (existingPhones.has(phone)) {
        errors.push({ rowNumber: row.rowNumber, phone, name, reason: '该手机号在系统中已存在' });
        continue;
      }
      if (seenInFile.has(phone)) {
        errors.push({ rowNumber: row.rowNumber, phone, name, reason: 'Excel 表格内手机号重复' });
        continue;
      }

      const matchedLevel = levelNameInput ? levelByName.get(levelNameInput) : defaultLevel;
      if (!matchedLevel) {
        errors.push({
          rowNumber: row.rowNumber,
          phone,
          name,
          reason: `会员等级「${levelNameInput}」不存在`
        });
        continue;
      }

      const principalNum = Number(principalStr);
      const giftNum = Number(giftStr);
      if (!Number.isFinite(principalNum) || principalNum < 0 || !Number.isFinite(giftNum) || giftNum < 0) {
        errors.push({
          rowNumber: row.rowNumber,
          phone,
          name,
          reason: '期初本金或赠送余额格式无效（须为非负数字）'
        });
        continue;
      }

      seenInFile.add(phone);
      validRows.push({
        rowNumber: row.rowNumber,
        phone,
        name,
        gender,
        birthday,
        levelId: matchedLevel.id,
        levelName: matchedLevel.name,
        principalFen: yuanToFen(principalNum),
        giftFen: yuanToFen(giftNum),
        remark
      });
    }

    return {
      validCount: validRows.length,
      errorCount: errors.length,
      validRows,
      errors
    };
  },

  confirmImportMembers(
    rows: MemberImportValidRow[],
    ctx: OperatorCtx
  ): { imported: number; skipped: number } {
    if (!rows || rows.length === 0) {
      return { imported: 0, skipped: 0 };
    }
    const now = nowDateTime();
    let imported = 0;
    let skipped = 0;

    transaction((txDb) => {
      const phones = rows.map((r) => r.phone);
      const existing = txDb
        .select({ phone: member.phone })
        .from(member)
        .where(inArray(member.phone, phones))
        .all();
      const existingSet = new Set(existing.map((e) => e.phone));

      for (const r of rows) {
        if (existingSet.has(r.phone)) {
          skipped += 1;
          continue;
        }
        existingSet.add(r.phone);

        const inserted = txDb
          .insert(member)
          .values({
            phone: r.phone,
            name: r.name,
            pinyin: buildPinyinKey(r.name),
            gender: r.gender,
            birthday: r.birthday,
            levelId: r.levelId,
            principalBalance: 0,
            giftBalance: 0,
            totalRecharge: r.principalFen,
            tagsJson: '["老会员导入"]',
            remark: r.remark,
            status: 'active',
            createdBy: ctx.staffId,
            createdAt: now,
            updatedAt: now
          })
          .returning({ id: member.id })
          .get();

        if (r.principalFen > 0 || r.giftFen > 0) {
          ledgerService.changeBalanceInTx(txDb, {
            memberId: inserted.id,
            type: 'init_import',
            principalChange: r.principalFen,
            giftChange: r.giftFen,
            staffId: ctx.staffId,
            remark: '老会员期初余额导入'
          });
        }

        imported += 1;
      }
    });

    operationLogService.log({
      staffId: ctx.staffId,
      action: 'MEMBER_IMPORT_EXCEL',
      targetType: 'member',
      after: { imported, skipped },
      remark: `老会员 Excel 批量导入：成功 ${imported} 人，跳过 ${skipped} 人`
    });

    return { imported, skipped };
  },

  async exportMembersExcel(query: MemberQuery, filePath: string): Promise<void> {
    const res = this.list({ ...query, page: 1, pageSize: 10000 });
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('会员档案列表');
    ws.columns = [
      { header: '手机号', key: 'phone', width: 15 },
      { header: '姓名', key: 'name', width: 12 },
      { header: '等级', key: 'levelName', width: 12 },
      { header: '折扣', key: 'discount', width: 10 },
      { header: '本金余额(元)', key: 'principal', width: 14 },
      { header: '赠送余额(元)', key: 'gift', width: 14 },
      { header: '总余额(元)', key: 'total', width: 14 },
      { header: '积分', key: 'points', width: 10 },
      { header: '累计消费(元)', key: 'consume', width: 14 },
      { header: '消费次数', key: 'visitCount', width: 10 },
      { header: '最近到店', key: 'lastVisitAt', width: 20 },
      { header: '状态', key: 'status', width: 10 }
    ];
    ws.getRow(1).font = { bold: true };

    for (const m of res.items) {
      ws.addRow({
        phone: m.phone,
        name: m.name,
        levelName: m.levelName,
        discount: m.discountRate === 1000 ? '无折扣' : `${(m.discountRate / 100).toFixed(1)}折`,
        principal: Number((m.principalBalance / 100).toFixed(2)),
        gift: Number((m.giftBalance / 100).toFixed(2)),
        total: Number((m.totalBalance / 100).toFixed(2)),
        points: m.points,
        consume: Number((m.totalConsume / 100).toFixed(2)),
        visitCount: m.visitCount,
        lastVisitAt: m.lastVisitAt ?? '',
        status: m.status === 'active' ? '正常' : m.status === 'refunded' ? '已退卡' : '已禁用'
      });
    }

    await wb.xlsx.writeFile(filePath);
  }
};
