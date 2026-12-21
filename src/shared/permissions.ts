/**
 * 全系统细粒度权限点枚举
 */
export const PERMISSIONS = {
  ORDER_CREATE: 'ORDER_CREATE',
  ORDER_EDIT_PRICE: 'ORDER_EDIT_PRICE',
  ORDER_DISCOUNT: 'ORDER_DISCOUNT',
  ORDER_VOID: 'ORDER_VOID',
  ORDER_REFUND: 'ORDER_REFUND',
  MEMBER_ADJUST_BALANCE: 'MEMBER_ADJUST_BALANCE',
  REPORT_VIEW: 'REPORT_VIEW',
  REPORT_PROFIT: 'REPORT_PROFIT',
  DATA_EXPORT: 'DATA_EXPORT',
  SETTING_MANAGE: 'SETTING_MANAGE',
  STAFF_MANAGE: 'STAFF_MANAGE',
  BACKUP_RESTORE: 'BACKUP_RESTORE'
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export type StaffRole = 'manager' | 'clerk';

export const ALL_PERMISSIONS: Permission[] = Object.values(PERMISSIONS);

export const PERMISSION_LABELS: Record<Permission, string> = {
  ORDER_CREATE: '收衣开单与取衣',
  ORDER_EDIT_PRICE: '修改单价与订单',
  ORDER_DISCOUNT: '整单打折与优惠',
  ORDER_VOID: '作废订单与异常登记',
  ORDER_REFUND: '退款与充值撤销',
  MEMBER_ADJUST_BALANCE: '手动调整会员余额',
  REPORT_VIEW: '查看营业报表',
  REPORT_PROFIT: '查看利润报表',
  DATA_EXPORT: '导出业务数据',
  SETTING_MANAGE: '系统与价格配置',
  STAFF_MANAGE: '员工与权限管理',
  BACKUP_RESTORE: '数据备份包导出与恢复'
};

/**
 * 角色默认权限集合
 */
export const ROLE_DEFAULT_PERMISSIONS: Record<StaffRole, Permission[]> = {
  manager: [...ALL_PERMISSIONS],
  clerk: [PERMISSIONS.ORDER_CREATE]
};

/**
 * 计算员工最终生效的权限点集合
 */
export function resolveEffectivePermissions(
  role: StaffRole,
  customPermissions?: string[] | null
): Permission[] {
  if (role === 'manager') {
    return [...ALL_PERMISSIONS];
  }
  if (customPermissions && customPermissions.length > 0) {
    return customPermissions.filter((p): p is Permission =>
      (ALL_PERMISSIONS as string[]).includes(p)
    );
  }
  return [...ROLE_DEFAULT_PERMISSIONS[role]];
}

export function hasPermission(
  role: StaffRole,
  customPermissions: string[] | null | undefined,
  required: Permission
): boolean {
  return resolveEffectivePermissions(role, customPermissions).includes(required);
}
