import { BrowserWindow } from 'electron';
import net from 'net';
import { randomUUID } from 'crypto';
import { eq } from 'drizzle-orm';
import { getDb } from '@main/db';
import { setting } from '@main/db/schema';
import { nowDateTime } from '@main/utils/time';
import { formatMoney } from '@shared/money';
import {
  DEFAULT_PRINTER_CONFIG,
  type LabelPrintItem,
  type PrinterConfig,
  type PrintJobVO,
  type ReceiptPrintData,
  type SystemPrinterInfo
} from '@shared/printer';
import { AppError, ERROR_CODES } from '@shared/ipc';
import { buildOpenCashboxEscPos, buildReceiptEscPos } from './escpos.builder';

const PRINTER_CONFIG_KEY = 'printer.config';

interface InternalPrintJob {
  id: string;
  type: 'receipt' | 'labels';
  title: string;
  payload: ReceiptPrintData | LabelPrintItem[];
  errorMsg: string;
  createdAt: string;
}

const pendingQueue: InternalPrintJob[] = [];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sendTcpRaw(host: string, port: number, buffer: Buffer, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!host.trim()) {
      reject(new Error('未配置网口打印机 IP 地址'));
      return;
    }
    const socket = new net.Socket();
    let settled = false;

    const done = (err?: Error): void => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };

    socket.setTimeout(timeoutMs);
    socket.on('timeout', () => done(new Error(`连接网口打印机超时 (${host}:${port})`)));
    socket.on('error', (err) => done(new Error(`网口打印机连接失败: ${err.message}`)));
    socket.connect(port, host, () => {
      socket.write(buffer, (writeErr) => {
        if (writeErr) done(writeErr);
        else socket.end(() => done());
      });
    });
  });
}

async function printHtmlSilent(html: string, deviceName: string, copies = 1): Promise<void> {
  const win = new BrowserWindow({
    show: false,
    width: 400,
    height: 600,
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await new Promise<void>((resolve, reject) => {
      win.webContents.print(
        {
          silent: true,
          printBackground: true,
          deviceName: deviceName || undefined,
          copies
        },
        (success, failureReason) => {
          if (success) resolve();
          else reject(new Error(failureReason || '系统打印机拒绝打印'));
        }
      );
    });
  } finally {
    if (!win.isDestroyed()) {
      win.close();
    }
  }
}

function renderReceiptHtml(data: ReceiptPrintData, config: PrinterConfig): string {
  const widthMm = config.receiptPaperWidth === 80 ? '76mm' : '54mm';
  const itemsHtml = data.items
    .map(
      (it, idx) => `
      <div class="row">
        <span>${idx + 1}.${it.isUrgent ? '[急]' : ''}${escapeHtml(it.categoryName)}-${escapeHtml(it.serviceTypeName)}</span>
        <span>${formatMoney(it.finalAmount)}</span>
      </div>
      ${
        it.color || (config.receiptShowDefects && it.defects.length > 0)
          ? `<div class="sub">${it.color ? `色:${escapeHtml(it.color)} ` : ''}${
              config.receiptShowDefects && it.defects.length > 0
                ? `瑕疵:${escapeHtml(it.defects.join('/'))}`
                : ''
            }</div>`
          : ''
      }`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { margin: 2mm; }
  body { font-family: "Microsoft YaHei", monospace; width: ${widthMm}; margin: 0; font-size: 12px; color: #000; }
  .center { text-align: center; }
  .title { font-size: 16px; font-weight: bold; margin-bottom: 4px; }
  .line { border-top: 1px dashed #000; margin: 6px 0; }
  .row { display: flex; justify-content: space-between; margin: 2px 0; }
  .bold { font-weight: bold; }
  .sub { font-size: 11px; color: #333; padding-left: 12px; }
  .barcode { text-align: center; font-family: monospace; font-size: 14px; letter-spacing: 2px; margin: 6px 0; font-weight: bold; }
  .disclaimer { font-size: 10px; margin-top: 6px; line-height: 1.4; }
</style>
</head>
<body>
  <div class="center title">${escapeHtml(data.shopName)}</div>
  ${data.isReprint ? '<div class="center bold">【重打凭证】</div>' : ''}
  ${config.receiptHeader ? `<div class="center">${escapeHtml(config.receiptHeader)}</div>` : ''}
  <div class="line"></div>
  <div>单号: ${escapeHtml(data.orderNo)}</div>
  <div>时间: ${escapeHtml(data.createdAt)}</div>
  <div>预计取衣: ${escapeHtml(data.expectedPickupDate)}</div>
  <div>顾客: ${escapeHtml(data.customerName || '散客')} ${config.receiptShowPhone ? escapeHtml(data.customerPhone) : ''}</div>
  <div>收银: ${escapeHtml(data.staffName)}</div>
  <div class="line"></div>
  ${itemsHtml}
  <div class="line"></div>
  <div class="row"><span>共 ${data.items.length} 件</span><span>原价 ${formatMoney(data.originalAmount)}</span></div>
  ${data.discountTotal > 0 ? `<div class="row"><span>优惠减免</span><span>-${formatMoney(data.discountTotal)}</span></div>` : ''}
  <div class="row bold"><span>应收金额</span><span>${formatMoney(data.payableAmount)}</span></div>
  <div class="row bold"><span>本次实付</span><span>${formatMoney(data.paidAmount)}</span></div>
  <div>支付方式: ${escapeHtml(data.paySummary)}</div>
  ${
    data.memberBalanceAfter !== undefined && data.memberBalanceAfter !== null
      ? `<div>会员剩余余额: ${formatMoney(data.memberBalanceAfter)}</div>`
      : ''
  }
  ${
    data.memberCardSummaries && data.memberCardSummaries.length > 0
      ? data.memberCardSummaries
          .map((s) => `<div>次卡余次: ${escapeHtml(s)}</div>`)
          .join('')
      : ''
  }
  <div class="line"></div>
  <div class="barcode">*${escapeHtml(data.orderNo)}*</div>
  ${data.shopPhone ? `<div class="center">电话: ${escapeHtml(data.shopPhone)}</div>` : ''}
  ${data.shopAddress ? `<div class="center">${escapeHtml(data.shopAddress)}</div>` : ''}
  ${config.receiptFooter ? `<div class="center">${escapeHtml(config.receiptFooter)}</div>` : ''}
  ${config.receiptDisclaimer ? `<div class="disclaimer">${escapeHtml(config.receiptDisclaimer)}</div>` : ''}
</body>
</html>`;
}

function renderLabelsHtml(items: LabelPrintItem[], config: PrinterConfig): string {
  const w = `${config.labelWidthMm}mm`;
  const h = `${config.labelHeightMm}mm`;
  const pages = items
    .map(
      (it) => `
    <div class="label">
      <div class="top">
        <span class="no">${escapeHtml(it.itemNo)}</span>
        ${it.isUrgent ? '<span class="urgent">急</span>' : ''}
      </div>
      <div class="main">${escapeHtml(it.categoryName)} · ${escapeHtml(it.serviceTypeName)}</div>
      <div class="meta">
        <span>${escapeHtml(it.customerName || '散客')} ${escapeHtml(it.phoneTail)}</span>
        <span>${escapeHtml(it.color || '')}</span>
      </div>
      <div class="bottom">取衣: ${escapeHtml(it.expectedPickupDate)}</div>
    </div>`
    )
    .join('');

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${w} ${h}; margin: 0; }
  body { margin: 0; font-family: "Microsoft YaHei", sans-serif; color: #000; }
  .label { width: ${w}; height: ${h}; padding: 1.5mm; box-sizing: border-box; page-break-after: always; display: flex; flex-direction: column; justify-content: space-between; }
  .top { display: flex; justify-content: space-between; align-items: center; }
  .no { font-size: 11px; font-weight: bold; font-family: monospace; }
  .urgent { background: #000; color: #fff; font-size: 10px; padding: 0 3px; font-weight: bold; }
  .main { font-size: 13px; font-weight: bold; }
  .meta { display: flex; justify-content: space-between; font-size: 10px; }
  .bottom { font-size: 10px; border-top: 1px solid #000; padding-top: 1px; }
</style>
</head>
<body>${pages}</body>
</html>`;
}

export const printerService = {
  getConfig(): PrinterConfig {
    const db = getDb();
    const row = db.select().from(setting).where(eq(setting.key, PRINTER_CONFIG_KEY)).get();
    if (!row) return { ...DEFAULT_PRINTER_CONFIG };
    try {
      return { ...DEFAULT_PRINTER_CONFIG, ...JSON.parse(row.value) };
    } catch {
      return { ...DEFAULT_PRINTER_CONFIG };
    }
  },

  saveConfig(patch: Partial<PrinterConfig>): PrinterConfig {
    const db = getDb();
    const merged = { ...this.getConfig(), ...patch };
    const now = nowDateTime();
    db.insert(setting)
      .values({ key: PRINTER_CONFIG_KEY, value: JSON.stringify(merged), updatedAt: now })
      .onConflictDoUpdate({
        target: setting.key,
        set: { value: JSON.stringify(merged), updatedAt: now }
      })
      .run();
    return merged;
  },

  async listSystemPrinters(): Promise<SystemPrinterInfo[]> {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: p.isDefault
    }));
  },

  async printReceipt(
    data: ReceiptPrintData,
    options?: { enqueueOnFail?: boolean }
  ): Promise<{ printed: boolean; jobId?: string }> {
    const config = this.getConfig();
    try {
      if (config.receiptMode === 'escpos_net') {
        const buf = buildReceiptEscPos(data, config);
        for (let i = 0; i < config.receiptCopies; i++) {
          await sendTcpRaw(config.receiptNetHost, config.receiptNetPort, buf);
        }
      } else {
        if (!config.receiptPrinterName) {
          throw new Error('未选择小票打印机，请前往【设置 -> 打印设置】配置');
        }
        const html = renderReceiptHtml(data, config);
        await printHtmlSilent(html, config.receiptPrinterName, config.receiptCopies);
      }
      return { printed: true };
    } catch (err) {
      const msg = (err as Error).message;
      if (options?.enqueueOnFail !== false) {
        const job: InternalPrintJob = {
          id: randomUUID(),
          type: 'receipt',
          title: `小票 ${data.orderNo}`,
          payload: data,
          errorMsg: msg,
          createdAt: nowDateTime()
        };
        pendingQueue.unshift(job);
        return { printed: false, jobId: job.id };
      }
      throw new AppError(ERROR_CODES.PRINT_001, `小票打印失败：${msg}`);
    }
  },

  async printLabels(
    items: LabelPrintItem[],
    options?: { enqueueOnFail?: boolean }
  ): Promise<{ printed: boolean; jobId?: string }> {
    if (items.length === 0) return { printed: true };
    const config = this.getConfig();
    try {
      if (!config.labelPrinterName) {
        throw new Error('未选择标签打印机，请前往【设置 -> 打印设置】配置');
      }
      const html = renderLabelsHtml(items, config);
      await printHtmlSilent(html, config.labelPrinterName, 1);
      return { printed: true };
    } catch (err) {
      const msg = (err as Error).message;
      if (options?.enqueueOnFail !== false) {
        const job: InternalPrintJob = {
          id: randomUUID(),
          type: 'labels',
          title: `标签 ${items[0].orderNo} (${items.length}张)`,
          payload: items,
          errorMsg: msg,
          createdAt: nowDateTime()
        };
        pendingQueue.unshift(job);
        return { printed: false, jobId: job.id };
      }
      throw new AppError(ERROR_CODES.PRINT_001, `标签打印失败：${msg}`);
    }
  },

  async openCashbox(): Promise<void> {
    const config = this.getConfig();
    if (config.receiptMode === 'escpos_net' && config.receiptNetHost.trim()) {
      await sendTcpRaw(config.receiptNetHost, config.receiptNetPort, buildOpenCashboxEscPos());
    }
  },

  listQueue(): PrintJobVO[] {
    return pendingQueue.map((j) => ({
      id: j.id,
      type: j.type,
      title: j.title,
      errorMsg: j.errorMsg,
      createdAt: j.createdAt
    }));
  },

  async retryJob(jobId: string): Promise<{ printed: boolean }> {
    const idx = pendingQueue.findIndex((j) => j.id === jobId);
    if (idx < 0) return { printed: false };
    const job = pendingQueue[idx];

    const res =
      job.type === 'receipt'
        ? await this.printReceipt(job.payload as ReceiptPrintData, { enqueueOnFail: false })
        : await this.printLabels(job.payload as LabelPrintItem[], { enqueueOnFail: false });

    if (res.printed) {
      pendingQueue.splice(idx, 1);
    }
    return { printed: res.printed };
  },

  clearJob(jobId: string): void {
    const idx = pendingQueue.findIndex((j) => j.id === jobId);
    if (idx >= 0) {
      pendingQueue.splice(idx, 1);
    }
  }
};
