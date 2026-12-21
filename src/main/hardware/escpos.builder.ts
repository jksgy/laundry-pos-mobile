import iconv from 'iconv-lite';
import { formatMoney } from '@shared/money';
import type { PrinterConfig, ReceiptPrintData } from '@shared/printer';

// 标准 ESC/POS 控制指令字节常量
export const ESCPOS = {
  INIT: Buffer.from([0x1b, 0x40]),
  ALIGN_LEFT: Buffer.from([0x1b, 0x61, 0x00]),
  ALIGN_CENTER: Buffer.from([0x1b, 0x61, 0x01]),
  ALIGN_RIGHT: Buffer.from([0x1b, 0x61, 0x02]),
  BOLD_ON: Buffer.from([0x1b, 0x45, 0x01]),
  BOLD_OFF: Buffer.from([0x1b, 0x45, 0x00]),
  DOUBLE_HEIGHT_ON: Buffer.from([0x1b, 0x21, 0x10]),
  DOUBLE_SIZE_ON: Buffer.from([0x1b, 0x21, 0x30]),
  NORMAL_SIZE: Buffer.from([0x1b, 0x21, 0x00]),
  FEED_LINE: Buffer.from([0x0a]),
  FEED_3_LINES: Buffer.from([0x1b, 0x64, 0x03]),
  CUT_PARTIAL: Buffer.from([0x1d, 0x56, 0x42, 0x00]),
  /** 标准钱箱脉冲指令：ESC p 0 25 250 */
  OPEN_CASHBOX: Buffer.from([0x1b, 0x70, 0x00, 0x19, 0xfa])
} as const;

/**
 * 计算字符串在 GBK 等宽热敏打印中的显示宽度（中文 2 列，ASCII 1 列）
 */
export function displayWidth(text: string): number {
  let width = 0;
  for (const ch of text) {
    width += ch.charCodeAt(0) > 127 ? 2 : 1;
  }
  return width;
}

/**
 * 左右两端对齐一行文本（适配 58mm=32列 / 80mm=48列）
 */
export function padBetween(left: string, right: string, totalCols: number): string {
  const lw = displayWidth(left);
  const rw = displayWidth(right);
  const gap = Math.max(1, totalCols - lw - rw);
  return `${left}${' '.repeat(gap)}${right}`;
}

export function encodeGbkLine(text: string): Buffer {
  // GBK 编码不含半角 ¥(U+00A5)，热敏打印需转为全角 ￥(U+FFE5) 避免乱码问号
  const gbkSafe = text.replace(/¥/g, '￥');
  return Buffer.concat([iconv.encode(gbkSafe, 'gbk'), ESCPOS.FEED_LINE]);
}

/**
 * 构建 CODE128 条码 ESC/POS 字节流（GS k 73 n {B data）
 */
export function buildCode128Barcode(code: string): Buffer {
  const content = `{B${code}`;
  const contentBuf = Buffer.from(content, 'ascii');
  return Buffer.concat([
    ESCPOS.ALIGN_CENTER,
    Buffer.from([0x1d, 0x68, 0x3c]), // 条码高度 60 dot
    Buffer.from([0x1d, 0x77, 0x02]), // 条码宽度 2
    Buffer.from([0x1d, 0x48, 0x02]), // HRI 字符打印在条码下方
    Buffer.from([0x1d, 0x6b, 0x49, contentBuf.length]),
    contentBuf,
    ESCPOS.FEED_LINE
  ]);
}

/**
 * 生成顾客收衣小票的完整 ESC/POS 字节流（纯函数，便于单元测试快照验证）
 */
export function buildReceiptEscPos(data: ReceiptPrintData, config: PrinterConfig): Buffer {
  const cols = config.receiptPaperWidth === 80 ? 48 : 32;
  const divider = '-'.repeat(cols);
  const chunks: Buffer[] = [ESCPOS.INIT];

  // 店名标题
  chunks.push(ESCPOS.ALIGN_CENTER, ESCPOS.BOLD_ON, ESCPOS.DOUBLE_HEIGHT_ON);
  chunks.push(encodeGbkLine(data.shopName || '洗衣店收银小票'));
  chunks.push(ESCPOS.NORMAL_SIZE, ESCPOS.BOLD_OFF);

  if (data.isReprint) {
    chunks.push(encodeGbkLine('【重打凭证】'));
  }
  if (config.receiptHeader.trim()) {
    chunks.push(encodeGbkLine(config.receiptHeader.trim()));
  }

  chunks.push(ESCPOS.ALIGN_LEFT);
  chunks.push(encodeGbkLine(divider));
  chunks.push(encodeGbkLine(`单号: ${data.orderNo}`));
  chunks.push(encodeGbkLine(`时间: ${data.createdAt}`));
  chunks.push(encodeGbkLine(`取衣: ${data.expectedPickupDate}`));
  chunks.push(
    encodeGbkLine(
      `顾客: ${data.customerName || '散客'}${
        config.receiptShowPhone && data.customerPhone ? ` ${data.customerPhone}` : ''
      }`
    )
  );
  chunks.push(encodeGbkLine(`收银: ${data.staffName}`));
  chunks.push(encodeGbkLine(divider));

  // 衣物明细
  for (let i = 0; i < data.items.length; i++) {
    const it = data.items[i];
    const urgentTag = it.isUrgent ? '[急]' : '';
    const left = `${i + 1}.${urgentTag}${it.categoryName}-${it.serviceTypeName}`;
    const right = formatMoney(it.finalAmount);
    chunks.push(encodeGbkLine(padBetween(left, right, cols)));

    const subParts: string[] = [];
    if (it.color) subParts.push(`色:${it.color}`);
    if (config.receiptShowDefects && it.defects.length > 0) {
      subParts.push(`瑕疵:${it.defects.join('/')}`);
    }
    if (subParts.length > 0) {
      chunks.push(encodeGbkLine(`   ${subParts.join(' ')}`));
    }
  }

  chunks.push(encodeGbkLine(divider));
  chunks.push(encodeGbkLine(padBetween(`件数: ${data.items.length} 件`, `原价: ${formatMoney(data.originalAmount)}`, cols)));
  if (data.discountTotal > 0) {
    chunks.push(encodeGbkLine(padBetween('优惠减免:', `-${formatMoney(data.discountTotal)}`, cols)));
  }

  chunks.push(ESCPOS.BOLD_ON);
  chunks.push(encodeGbkLine(padBetween('应收金额:', formatMoney(data.payableAmount), cols)));
  chunks.push(encodeGbkLine(padBetween('本次实付:', formatMoney(data.paidAmount), cols)));
  chunks.push(ESCPOS.BOLD_OFF);

  if (data.paidAmount < data.payableAmount) {
    chunks.push(
      encodeGbkLine(padBetween('尚欠金额:', formatMoney(data.payableAmount - data.paidAmount), cols))
    );
  }
  chunks.push(encodeGbkLine(`支付: ${data.paySummary}`));

  if (data.memberBalanceAfter !== undefined && data.memberBalanceAfter !== null) {
    chunks.push(encodeGbkLine(`会员余额: ${formatMoney(data.memberBalanceAfter)}`));
  }
  if (data.memberCardSummaries && data.memberCardSummaries.length > 0) {
    for (const summary of data.memberCardSummaries) {
      chunks.push(encodeGbkLine(`次卡余次: ${summary}`));
    }
  }

  chunks.push(encodeGbkLine(divider));

  // 订单号条码
  chunks.push(buildCode128Barcode(data.orderNo));

  chunks.push(ESCPOS.ALIGN_CENTER);
  if (data.shopPhone) {
    chunks.push(encodeGbkLine(`电话: ${data.shopPhone}`));
  }
  if (data.shopAddress) {
    chunks.push(encodeGbkLine(data.shopAddress));
  }
  if (config.receiptFooter.trim()) {
    chunks.push(encodeGbkLine(config.receiptFooter.trim()));
  }
  if (config.receiptDisclaimer.trim()) {
    chunks.push(ESCPOS.ALIGN_LEFT);
    chunks.push(encodeGbkLine(config.receiptDisclaimer.trim()));
  }

  chunks.push(ESCPOS.FEED_3_LINES, ESCPOS.CUT_PARTIAL);
  return Buffer.concat(chunks);
}

/**
 * 开钱箱指令字节流
 */
export function buildOpenCashboxEscPos(): Buffer {
  return Buffer.from(ESCPOS.OPEN_CASHBOX);
}
