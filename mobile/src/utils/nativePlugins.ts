import { Capacitor, registerPlugin } from '@capacitor/core';
import type { OrderDetailVO, PayMethod } from '@shared/order';
import { fenToYuan } from '@shared/money';

export interface DiscoveredHost {
  ip: string;
  port: number;
  url: string;
  shopName: string;
  version: string;
}

export interface PairedBluetoothDevice {
  name: string;
  address: string;
}

interface LanDiscoveryPluginInterface {
  discover(options?: { timeoutMs?: number }): Promise<{ hosts: DiscoveredHost[] }>;
}

interface BluetoothPrinterPluginInterface {
  listPaired(): Promise<{ devices: PairedBluetoothDevice[] }>;
  printBase64(options: { address: string; base64: string }): Promise<{ ok: boolean }>;
}

const LanDiscovery = registerPlugin<LanDiscoveryPluginInterface>('LanDiscovery');
const BluetoothPrinter = registerPlugin<BluetoothPrinterPluginInterface>('BluetoothPrinter');

const STORAGE_BT_PRINTER = 'laundry_mobile_bt_printer';

export function getSavedBtPrinter(): PairedBluetoothDevice | null {
  try {
    const raw = localStorage.getItem(STORAGE_BT_PRINTER);
    if (!raw) return null;
    return JSON.parse(raw) as PairedBluetoothDevice;
  } catch {
    return null;
  }
}

export function saveBtPrinter(device: PairedBluetoothDevice | null): void {
  if (!device) {
    localStorage.removeItem(STORAGE_BT_PRINTER);
  } else {
    localStorage.setItem(STORAGE_BT_PRINTER, JSON.stringify(device));
  }
}

export async function discoverLanHosts(timeoutMs = 1600): Promise<DiscoveredHost[]> {
  if (!Capacitor.isNativePlatform()) {
    return [];
  }
  const res = await LanDiscovery.discover({ timeoutMs });
  return res.hosts ?? [];
}

export async function listPairedBluetoothPrinters(): Promise<PairedBluetoothDevice[]> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('蓝牙打印仅支持在安卓手机 APP 中使用');
  }
  const res = await BluetoothPrinter.listPaired();
  return res.devices ?? [];
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * 将小票文本包装为标准 ESC/POS 初始化 + 正文 + 走纸指令并通过蓝牙发送
 */
export async function printTextToBluetooth(address: string, text: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('蓝牙打印仅支持在安卓手机 APP 中使用');
  }
  const initCmd = new Uint8Array([0x1b, 0x40]); // ESC @ 初始化
  const bodyBytes = new TextEncoder().encode(`${text}\n\n\n`);
  const cutCmd = new Uint8Array([0x1d, 0x56, 0x42, 0x00]); // GS V B 0 半切/走纸

  const merged = new Uint8Array(initCmd.length + bodyBytes.length + cutCmd.length);
  merged.set(initCmd, 0);
  merged.set(bodyBytes, initCmd.length);
  merged.set(cutCmd, initCmd.length + bodyBytes.length);

  await BluetoothPrinter.printBase64({
    address,
    base64: bytesToBase64(merged)
  });
}

const PAY_LABELS: Record<PayMethod, string> = {
  cash: '现金',
  wechat: '微信',
  alipay: '支付宝',
  balance: '会员余额'
};

export function buildOrderReceiptText(detail: OrderDetailVO, shopName: string): string {
  const lines: string[] = [];
  lines.push(`      ${shopName}`);
  lines.push('================================');
  lines.push(`订单号: ${detail.orderNo}`);
  lines.push(`开单时间: ${detail.createdAt}`);
  lines.push(`预计取衣: ${detail.expectedPickupDate}`);
  lines.push(`顾客: ${detail.customerName} ${detail.customerPhone || ''}`.trim());
  lines.push(`经办: ${detail.staffName}`);
  lines.push('--------------------------------');
  detail.items.forEach((it, idx) => {
    lines.push(`${idx + 1}. ${it.categoryName} (${it.serviceTypeName})  ¥${fenToYuan(it.finalAmount)}`);
    const meta: string[] = [];
    if (it.color) meta.push(it.color);
    if (it.isUrgent) meta.push('加急');
    if (it.defects.length > 0) meta.push(`瑕疵:${it.defects.join('/')}`);
    if (meta.length > 0) {
      lines.push(`   [${meta.join(' · ')}]`);
    }
  });
  lines.push('--------------------------------');
  lines.push(`原价合计: ¥${fenToYuan(detail.originalAmount)}`);
  const discount =
    detail.memberDiscountAmount +
    detail.orderDiscountAmount +
    detail.cardDeductAmount +
    detail.pointsDeductAmount;
  if (discount > 0) {
    lines.push(`优惠抵扣: -¥${fenToYuan(discount)}`);
  }
  lines.push(`应收金额: ¥${fenToYuan(detail.payableAmount)}`);
  lines.push(`实收金额: ¥${fenToYuan(detail.paidAmount)}`);

  const payIn = detail.payments.filter((p) => p.direction === 'in');
  if (payIn.length > 0) {
    lines.push(
      `支付方式: ${payIn.map((p) => `${PAY_LABELS[p.payMethod] || p.payMethod} ¥${fenToYuan(p.amount)}`).join(' + ')}`
    );
  } else {
    lines.push('支付方式: 取衣时付');
  }
  lines.push('================================');
  lines.push('请妥善保管小票，凭单或手机号取衣');
  lines.push('感谢光临，祝您生活愉快！');
  return lines.join('\n');
}
