export type PrinterDriverMode = 'system' | 'escpos_net';

export interface PrinterConfig {
  receiptMode: PrinterDriverMode;
  receiptPrinterName: string; // 系统打印机名
  receiptNetHost: string; // 网口 IP，如 192.168.1.100
  receiptNetPort: number; // 默认 9100
  receiptPaperWidth: 58 | 80;
  receiptCopies: 1 | 2;
  receiptHeader: string;
  receiptFooter: string;
  receiptDisclaimer: string;
  receiptShowDefects: boolean;
  receiptShowPhone: boolean;
  autoOpenCashboxOnCash: boolean;

  labelMode: 'system';
  labelPrinterName: string;
  labelWidthMm: 40 | 50;
  labelHeightMm: 30;
  autoPrintOnOrder: boolean;
}

export const DEFAULT_PRINTER_CONFIG: PrinterConfig = {
  receiptMode: 'system',
  receiptPrinterName: '',
  receiptNetHost: '',
  receiptNetPort: 9100,
  receiptPaperWidth: 58,
  receiptCopies: 1,
  receiptHeader: '',
  receiptFooter: '感谢惠顾，请凭此小票取衣',
  receiptDisclaimer:
    '免责声明：贵重物品请自行取出；衣物请于预计取衣日起30日内领取，逾期按店规收取保管费。',
  receiptShowDefects: true,
  receiptShowPhone: true,
  autoOpenCashboxOnCash: true,

  labelMode: 'system',
  labelPrinterName: '',
  labelWidthMm: 40,
  labelHeightMm: 30,
  autoPrintOnOrder: true
};

export interface ReceiptPrintData {
  shopName: string;
  shopPhone: string;
  shopAddress: string;
  orderNo: string;
  createdAt: string;
  expectedPickupDate: string;
  customerName: string;
  customerPhone: string;
  staffName: string;
  items: Array<{
    itemNo: string;
    categoryName: string;
    serviceTypeName: string;
    color?: string | null;
    defects: string[];
    finalAmount: number;
    isUrgent: boolean;
  }>;
  originalAmount: number;
  discountTotal: number;
  payableAmount: number;
  paidAmount: number;
  paySummary: string;
  memberBalanceAfter?: number | null;
  memberCardSummaries?: string[];
  isReprint?: boolean;
}

export interface LabelPrintItem {
  itemNo: string;
  orderNo: string;
  customerName: string;
  phoneTail: string;
  categoryName: string;
  serviceTypeName: string;
  color?: string | null;
  isUrgent: boolean;
  expectedPickupDate: string;
}

export interface PrintJobVO {
  id: string;
  type: 'receipt' | 'labels';
  title: string;
  errorMsg: string;
  createdAt: string;
}

export interface SystemPrinterInfo {
  name: string;
  displayName: string;
  isDefault: boolean;
}
