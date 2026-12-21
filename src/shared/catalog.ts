import type { PriceMode } from './pricing';

export type DictType = 'color' | 'defect' | 'accessory' | 'expense_category';

export interface CategoryGroupVO {
  id: number;
  name: string;
  sort: number;
  status: 'active' | 'disabled';
}

export interface CategoryVO {
  id: number;
  groupId: number;
  name: string;
  pinyin: string;
  icon: string | null;
  isCommon: boolean;
  allowDiscount: boolean;
  sort: number;
  status: 'active' | 'disabled';
}

export interface ServiceTypeVO {
  id: number;
  name: string;
  defaultDays: number;
  allowDiscount: boolean;
  sort: number;
  status: 'active' | 'disabled';
}

export interface PriceVO {
  id: number;
  categoryId: number;
  serviceTypeId: number;
  priceMode: PriceMode;
  price: number; // 分
  memberPrice: number | null; // 分
  status: 'active' | 'disabled';
}

export interface AddonServiceVO {
  id: number;
  name: string;
  priceType: 'fixed' | 'percent';
  value: number;
  isUrgent: boolean;
  sort: number;
  status: 'active' | 'disabled';
}

export interface DictItemVO {
  id: number;
  type: DictType;
  name: string;
  extra: string | null;
  sort: number;
  status: 'active' | 'disabled';
}

export interface FullCatalogVO {
  groups: CategoryGroupVO[];
  categories: CategoryVO[];
  serviceTypes: ServiceTypeVO[];
  prices: PriceVO[];
  addons: AddonServiceVO[];
  dicts: DictItemVO[];
}

export interface SaveGroupDTO {
  id?: number;
  name: string;
  sort?: number;
  status?: 'active' | 'disabled';
}

export interface SaveCategoryDTO {
  id?: number;
  groupId: number;
  name: string;
  pinyin?: string;
  icon?: string | null;
  isCommon?: boolean;
  allowDiscount?: boolean;
  sort?: number;
  status?: 'active' | 'disabled';
}

export interface SaveServiceTypeDTO {
  id?: number;
  name: string;
  defaultDays: number;
  allowDiscount?: boolean;
  sort?: number;
  status?: 'active' | 'disabled';
}

export interface PriceCellDTO {
  categoryId: number;
  serviceTypeId: number;
  priceMode: PriceMode;
  /** null 表示移除该品类此项服务 */
  price: number | null;
  memberPrice?: number | null;
}

export interface SaveAddonDTO {
  id?: number;
  name: string;
  priceType: 'fixed' | 'percent';
  value: number;
  isUrgent?: boolean;
  sort?: number;
  status?: 'active' | 'disabled';
}

export interface SaveDictItemDTO {
  id?: number;
  type: DictType;
  name: string;
  extra?: string | null;
  sort?: number;
  status?: 'active' | 'disabled';
}

export interface PriceImportRow {
  rowNumber: number;
  groupName: string;
  categoryName: string;
  serviceName: string;
  priceMode: PriceMode;
  priceFen: number;
  memberPriceFen: number | null;
  action: 'insert' | 'update' | 'unchanged';
  oldPriceFen?: number;
}

export interface PriceImportErrorRow {
  rowNumber: number;
  reason: string;
}

export interface PriceImportPreviewVO {
  insertCount: number;
  updateCount: number;
  unchangedCount: number;
  errorCount: number;
  rows: PriceImportRow[];
  errors: PriceImportErrorRow[];
}
