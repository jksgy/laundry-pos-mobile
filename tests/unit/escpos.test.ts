import { describe, it, expect } from 'vitest';
import iconv from 'iconv-lite';
import {
  buildCode128Barcode,
  buildOpenCashboxEscPos,
  buildReceiptEscPos,
  ESCPOS,
  padBetween
} from '@main/hardware/escpos.builder';
import { DEFAULT_PRINTER_CONFIG, type ReceiptPrintData } from '@shared/printer';

const sampleReceipt: ReceiptPrintData = {
  shopName: '洁净干洗生活馆',
  shopPhone: '13800138000',
  shopAddress: '人民路 88 号',
  orderNo: '2612210001',
  createdAt: '2026-12-21 10:30:00',
  expectedPickupDate: '2026-12-24',
  customerName: '张三',
  customerPhone: '13912345678',
  staffName: '王店长',
  items: [
    {
      itemNo: '2612210001-01',
      categoryName: '衬衫',
      serviceTypeName: '干洗',
      color: '白色',
      defects: ['油渍'],
      finalAmount: 1500,
      isUrgent: false
    },
    {
      itemNo: '2612210001-02',
      categoryName: '羽绒服（长款）',
      serviceTypeName: '精洗',
      color: '黑色',
      defects: [],
      finalAmount: 6200,
      isUrgent: true
    }
  ],
  originalAmount: 7700,
  discountTotal: 0,
  payableAmount: 7700,
  paidAmount: 7700,
  paySummary: '现金 ¥77.00'
};

describe('ESC/POS 小票与钱箱指令生成', () => {
  it('padBetween 应按中文双宽对齐', () => {
    const line = padBetween('衬衫', '¥15.00', 32);
    expect(line.startsWith('衬衫')).toBe(true);
    expect(line.endsWith('¥15.00')).toBe(true);
  });

  it('58mm 小票应包含初始化指令、GBK 中文内容、CODE128 条码与切纸指令', () => {
    const buf = buildReceiptEscPos(sampleReceipt, {
      ...DEFAULT_PRINTER_CONFIG,
      receiptPaperWidth: 58
    });
    expect(buf.subarray(0, 2).equals(ESCPOS.INIT)).toBe(true);
    expect(buf.subarray(buf.length - 4).equals(ESCPOS.CUT_PARTIAL)).toBe(true);

    const decoded = iconv.decode(buf, 'gbk');
    expect(decoded).toContain('洁净干洗生活馆');
    expect(decoded).toContain('2612210001');
    expect(decoded).toContain('衬衫-干洗');
    expect(decoded).toContain('[急]羽绒服（长款）-精洗');
    expect(decoded).toContain('瑕疵:油渍');
    expect(decoded).toContain('￥77.00');
  });

  it('80mm 小票横线宽度应为 48 列且重打时标注重打凭证', () => {
    const buf = buildReceiptEscPos(
      { ...sampleReceipt, isReprint: true },
      { ...DEFAULT_PRINTER_CONFIG, receiptPaperWidth: 80 }
    );
    const decoded = iconv.decode(buf, 'gbk');
    expect(decoded).toContain('-'.repeat(48));
    expect(decoded).toContain('【重打凭证】');
  });

  it('CODE128 条码与开钱箱指令字节准确', () => {
    const barcode = buildCode128Barcode('2612210001');
    expect(barcode.includes(Buffer.from('{B2612210001', 'ascii'))).toBe(true);
    expect(buildOpenCashboxEscPos().equals(Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa]))).toBe(
      true
    );
  });
});
