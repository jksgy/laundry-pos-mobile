import dayjs from 'dayjs';
import { asc, eq } from 'drizzle-orm';
import { getDb } from '@main/db';
import { staff } from '@main/db/schema';
import { hashPin, isValidPinFormat, verifyPin } from '@main/utils/pinHash';
import { nowDateTime } from '@main/utils/time';
import {
  AppError,
  ERROR_CODES,
  type CreateStaffDTO,
  type StaffLoginCardVO,
  type StaffVO,
  type UpdateStaffDTO
} from '@shared/ipc';
import { resolveEffectivePermissions, type StaffRole } from '@shared/permissions';
import { operationLogService } from './operationLog.service';

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MINUTES = 5;

type StaffRow = typeof staff.$inferSelect;

function parsePermissions(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function toStaffVO(row: StaffRow): StaffVO {
  const role = (row.role === 'manager' ? 'manager' : 'clerk') as StaffRole;
  const custom = parsePermissions(row.permissions);
  return {
    id: row.id,
    name: row.name,
    role,
    permissions: resolveEffectivePermissions(role, custom),
    avatar: row.avatar,
    status: row.status === 'disabled' ? 'disabled' : 'active',
    createdAt: row.createdAt,
    updatedAt: row.updatedAt
  };
}

export const staffService = {
  countAll(): number {
    const db = getDb();
    return db.select().from(staff).all().length;
  },

  list(includeDisabled = true): StaffVO[] {
    const db = getDb();
    const rows = includeDisabled
      ? db.select().from(staff).orderBy(asc(staff.id)).all()
      : db.select().from(staff).where(eq(staff.status, 'active')).orderBy(asc(staff.id)).all();
    return rows.map(toStaffVO);
  },

  listLoginCards(): StaffLoginCardVO[] {
    return this.list(false).map((s) => ({
      id: s.id,
      name: s.name,
      role: s.role,
      avatar: s.avatar
    }));
  },

  getById(id: number): StaffVO | null {
    const db = getDb();
    const row = db.select().from(staff).where(eq(staff.id, id)).get();
    return row ? toStaffVO(row) : null;
  },

  create(
    dto: CreateStaffDTO,
    operator?: { staffId?: number | null; authorizerId?: number | null; skipLog?: boolean }
  ): StaffVO {
    const name = dto.name.trim();
    if (!name) {
      throw new AppError(ERROR_CODES.SYS_002, '员工姓名不能为空');
    }
    if (!isValidPinFormat(dto.pin)) {
      throw new AppError(ERROR_CODES.SYS_002, 'PIN 码必须为 4~6 位纯数字');
    }

    const db = getDb();
    const now = nowDateTime();
    const inserted = db
      .insert(staff)
      .values({
        name,
        pinHash: hashPin(dto.pin),
        role: dto.role,
        permissions: JSON.stringify(dto.permissions ?? []),
        avatar: dto.avatar ?? null,
        failedAttempts: 0,
        lockedUntil: null,
        status: 'active',
        createdAt: now,
        updatedAt: now
      })
      .returning()
      .get();

    const vo = toStaffVO(inserted);
    if (!operator?.skipLog) {
      operationLogService.log({
        staffId: operator?.staffId ?? null,
        authorizerId: operator?.authorizerId ?? null,
        action: 'STAFF_CREATE',
        targetType: 'staff',
        targetId: vo.id,
        after: vo,
        remark: `新增员工：${vo.name}（${vo.role === 'manager' ? '店长' : '店员'}）`
      });
    }
    return vo;
  },

  update(
    dto: UpdateStaffDTO,
    operator?: { staffId?: number | null; authorizerId?: number | null }
  ): StaffVO {
    const db = getDb();
    const existing = db.select().from(staff).where(eq(staff.id, dto.id)).get();
    if (!existing) {
      throw new AppError(ERROR_CODES.AUTH_006, '员工不存在');
    }
    const name = dto.name.trim();
    if (!name) {
      throw new AppError(ERROR_CODES.SYS_002, '员工姓名不能为空');
    }

    // 防止停用或降级最后一个在职店长
    if (existing.role === 'manager' && dto.role !== 'manager') {
      const activeManagers = db
        .select()
        .from(staff)
        .where(eq(staff.status, 'active'))
        .all()
        .filter((s) => s.role === 'manager');
      if (activeManagers.length <= 1) {
        throw new AppError(ERROR_CODES.SYS_002, '系统至少需要保留一名在职店长');
      }
    }

    const before = toStaffVO(existing);
    const updated = db
      .update(staff)
      .set({
        name,
        role: dto.role,
        permissions: JSON.stringify(dto.permissions ?? []),
        avatar: dto.avatar ?? existing.avatar,
        updatedAt: nowDateTime()
      })
      .where(eq(staff.id, dto.id))
      .returning()
      .get();

    const after = toStaffVO(updated);
    operationLogService.log({
      staffId: operator?.staffId ?? null,
      authorizerId: operator?.authorizerId ?? null,
      action: 'STAFF_UPDATE',
      targetType: 'staff',
      targetId: after.id,
      before,
      after,
      remark: `修改员工：${after.name}`
    });
    return after;
  },

  resetPin(
    staffId: number,
    newPin: string,
    operator?: { staffId?: number | null; authorizerId?: number | null }
  ): void {
    if (!isValidPinFormat(newPin)) {
      throw new AppError(ERROR_CODES.SYS_002, '新 PIN 码必须为 4~6 位纯数字');
    }
    const db = getDb();
    const existing = db.select().from(staff).where(eq(staff.id, staffId)).get();
    if (!existing) {
      throw new AppError(ERROR_CODES.AUTH_006, '员工不存在');
    }

    db.update(staff)
      .set({
        pinHash: hashPin(newPin),
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: nowDateTime()
      })
      .where(eq(staff.id, staffId))
      .run();

    operationLogService.log({
      staffId: operator?.staffId ?? null,
      authorizerId: operator?.authorizerId ?? null,
      action: 'STAFF_RESET_PIN',
      targetType: 'staff',
      targetId: staffId,
      remark: `重置员工 ${existing.name} 的 PIN 码`
    });
  },

  toggleStatus(
    staffId: number,
    status: 'active' | 'disabled',
    operator?: { staffId?: number | null; authorizerId?: number | null }
  ): void {
    const db = getDb();
    const existing = db.select().from(staff).where(eq(staff.id, staffId)).get();
    if (!existing) {
      throw new AppError(ERROR_CODES.AUTH_006, '员工不存在');
    }

    if (status === 'disabled' && existing.role === 'manager') {
      const activeManagers = db
        .select()
        .from(staff)
        .where(eq(staff.status, 'active'))
        .all()
        .filter((s) => s.role === 'manager');
      if (activeManagers.length <= 1) {
        throw new AppError(ERROR_CODES.SYS_002, '不能停用最后一名在职店长');
      }
    }

    db.update(staff)
      .set({
        status,
        failedAttempts: status === 'active' ? 0 : existing.failedAttempts,
        lockedUntil: status === 'active' ? null : existing.lockedUntil,
        updatedAt: nowDateTime()
      })
      .where(eq(staff.id, staffId))
      .run();

    operationLogService.log({
      staffId: operator?.staffId ?? null,
      authorizerId: operator?.authorizerId ?? null,
      action: 'STAFF_STATUS_CHANGE',
      targetType: 'staff',
      targetId: staffId,
      before: { status: existing.status },
      after: { status },
      remark: `${status === 'disabled' ? '停用' : '启用'}员工：${existing.name}`
    });
  },

  /**
   * 校验员工 PIN（连续错 5 次锁定 5 分钟）
   */
  verifyStaffPin(staffId: number, pin: string, nowMs = Date.now()): StaffVO {
    const db = getDb();
    const row = db.select().from(staff).where(eq(staff.id, staffId)).get();
    if (!row || row.status !== 'active') {
      throw new AppError(ERROR_CODES.AUTH_006, '员工不存在或已停用');
    }

    if (row.lockedUntil) {
      const lockedUntilMs = dayjs(row.lockedUntil).valueOf();
      if (nowMs < lockedUntilMs) {
        const remainSec = Math.ceil((lockedUntilMs - nowMs) / 1000);
        const remainMin = Math.ceil(remainSec / 60);
        throw new AppError(
          ERROR_CODES.AUTH_002,
          `连续输入错误次数过多，账号已锁定，请 ${remainMin} 分钟后再试`,
          { remainSec }
        );
      }
    }

    const ok = verifyPin(pin, row.pinHash);
    if (!ok) {
      const nextAttempts = row.failedAttempts + 1;
      if (nextAttempts >= MAX_FAILED_ATTEMPTS) {
        const lockUntilStr = dayjs(nowMs)
          .add(LOCK_DURATION_MINUTES, 'minute')
          .format('YYYY-MM-DD HH:mm:ss');
        db.update(staff)
          .set({
            failedAttempts: nextAttempts,
            lockedUntil: lockUntilStr,
            updatedAt: nowDateTime()
          })
          .where(eq(staff.id, staffId))
          .run();
        throw new AppError(
          ERROR_CODES.AUTH_002,
          `PIN 码连续错误 ${MAX_FAILED_ATTEMPTS} 次，账号已锁定 ${LOCK_DURATION_MINUTES} 分钟`
        );
      }

      db.update(staff)
        .set({
          failedAttempts: nextAttempts,
          lockedUntil: null,
          updatedAt: nowDateTime()
        })
        .where(eq(staff.id, staffId))
        .run();

      const remaining = MAX_FAILED_ATTEMPTS - nextAttempts;
      throw new AppError(
        ERROR_CODES.AUTH_001,
        `PIN 码错误，还可尝试 ${remaining} 次`,
        { remainingAttempts: remaining }
      );
    }

    // 校验通过，清零失败计数
    if (row.failedAttempts > 0 || row.lockedUntil) {
      db.update(staff)
        .set({
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: nowDateTime()
        })
        .where(eq(staff.id, staffId))
        .run();
    }

    return toStaffVO(row);
  }
};
