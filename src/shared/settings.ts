export type RoundOffRule = 'none' | 'fen' | 'jiao' | 'yuan';
export type BalanceDeductOrder = 'principal_first' | 'gift_first' | 'proportional';
export type CardRefundRule = 'principal_only' | 'all';

export interface AppSettings {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  autoLockMinutes: number;
  backupRetentionCount: number;
  secondaryBackupDir: string;
  roundOffRule: RoundOffRule;
  balanceDeductOrder: BalanceDeductOrder;
  cardRefundRule: CardRefundRule;
  allowCreditOrder: boolean;
  defaultPickupDays: number;
  pointsEnabled: boolean;
  pointsPerYuan: number;
  pointsPerYuanRedeem: number;
}

export interface SettingMeta<K extends keyof AppSettings = keyof AppSettings> {
  key: K;
  defaultValue: AppSettings[K];
  label: string;
  description: string;
}

export const SETTING_DEFINITIONS: { [K in keyof AppSettings]: SettingMeta<K> } = {
  shopName: {
    key: 'shopName',
    defaultValue: '洁净干洗店',
    label: '店铺名称',
    description: '显示在顶部导航与小票页眉'
  },
  shopPhone: {
    key: 'shopPhone',
    defaultValue: '',
    label: '联系电话',
    description: '打印在小票上的门店服务电话'
  },
  shopAddress: {
    key: 'shopAddress',
    defaultValue: '',
    label: '店铺地址',
    description: '打印在小票上的门店地址'
  },
  autoLockMinutes: {
    key: 'autoLockMinutes',
    defaultValue: 15,
    label: '自动锁屏时间（分钟）',
    description: '无操作超过设定分钟数后自动锁屏，设为 0 表示关闭'
  },
  backupRetentionCount: {
    key: 'backupRetentionCount',
    defaultValue: 30,
    label: '本地自动备份保留份数',
    description: '超出保留份数后自动清理最旧的备份文件'
  },
  secondaryBackupDir: {
    key: 'secondaryBackupDir',
    defaultValue: '',
    label: '第二备份目录',
    description: '可选其他磁盘或 U 盘目录，每次备份成功后自动同步一份'
  },
  roundOffRule: {
    key: 'roundOffRule',
    defaultValue: 'none',
    label: '抹零规则',
    description: '结算时应付金额的抹零方式'
  },
  balanceDeductOrder: {
    key: 'balanceDeductOrder',
    defaultValue: 'proportional',
    label: '余额扣款顺序',
    description: '会员消费时本金余额与赠送余额的扣除策略'
  },
  cardRefundRule: {
    key: 'cardRefundRule',
    defaultValue: 'principal_only',
    label: '退卡规则',
    description: '会员退卡时是否仅退还剩余本金'
  },
  allowCreditOrder: {
    key: 'allowCreditOrder',
    defaultValue: true,
    label: '允许取衣时付款（挂账）',
    description: '收衣开单时是否允许顾客取衣时再结清款项'
  },
  defaultPickupDays: {
    key: 'defaultPickupDays',
    defaultValue: 3,
    label: '默认取衣天数',
    description: '当服务类型未单独配置时的默认预计取衣天数'
  },
  pointsEnabled: {
    key: 'pointsEnabled',
    defaultValue: false,
    label: '开启会员积分',
    description: '开启后消费可自动累积积分并支持积分抵现'
  },
  pointsPerYuan: {
    key: 'pointsPerYuan',
    defaultValue: 1,
    label: '每消费 1 元赠送积分',
    description: '按订单实付金额每满 1 元累积的积分数'
  },
  pointsPerYuanRedeem: {
    key: 'pointsPerYuanRedeem',
    defaultValue: 100,
    label: '多少积分可抵扣 1 元',
    description: '结账时积分抵现的兑换比例，例如 100 表示 100 积分抵 1 元'
  }
};

export function getDefaultSettings(): AppSettings {
  return {
    shopName: SETTING_DEFINITIONS.shopName.defaultValue,
    shopPhone: SETTING_DEFINITIONS.shopPhone.defaultValue,
    shopAddress: SETTING_DEFINITIONS.shopAddress.defaultValue,
    autoLockMinutes: SETTING_DEFINITIONS.autoLockMinutes.defaultValue,
    backupRetentionCount: SETTING_DEFINITIONS.backupRetentionCount.defaultValue,
    secondaryBackupDir: SETTING_DEFINITIONS.secondaryBackupDir.defaultValue,
    roundOffRule: SETTING_DEFINITIONS.roundOffRule.defaultValue,
    balanceDeductOrder: SETTING_DEFINITIONS.balanceDeductOrder.defaultValue,
    cardRefundRule: SETTING_DEFINITIONS.cardRefundRule.defaultValue,
    allowCreditOrder: SETTING_DEFINITIONS.allowCreditOrder.defaultValue,
    defaultPickupDays: SETTING_DEFINITIONS.defaultPickupDays.defaultValue,
    pointsEnabled: SETTING_DEFINITIONS.pointsEnabled.defaultValue,
    pointsPerYuan: SETTING_DEFINITIONS.pointsPerYuan.defaultValue,
    pointsPerYuanRedeem: SETTING_DEFINITIONS.pointsPerYuanRedeem.defaultValue
  };
}
