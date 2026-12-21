import type { RoundOffRule } from './settings';

export type RoundingMode = 'round' | 'floor' | 'ceil';

/**
 * 将金额（元）安全转换为整数“分”，杜绝浮点误差。
 * 支持数字或字符串（最多两位小数，如 "12.5"、"19.99"、"-0.05"、0.1）
 */
export function yuanToFen(input: string | number): number {
  let raw: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) {
      throw new RangeError(`非法金额数值: ${input}`);
    }
    raw = input.toString();
  } else {
    raw = input.trim();
  }

  if (raw.length === 0) {
    throw new RangeError('金额不能为空');
  }

  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) {
    throw new RangeError(`非法金额格式: "${input}"`);
  }

  const sign = match[1] === '-' ? -1 : 1;
  const intPart = match[2];
  const fracPart = match[3] ?? '';

  if (fracPart.length > 2) {
    // 超过两位小数时，按第三位四舍五入，依然使用纯字符串/整数运算
    const padded = fracPart.slice(0, 2);
    const thirdDigit = Number(fracPart[2]);
    let absFen = Number(intPart) * 100 + Number(padded);
    if (thirdDigit >= 5) {
      absFen += 1;
    }
    const result = sign * absFen;
    return result === 0 ? 0 : result;
  }

  const paddedFrac = fracPart.padEnd(2, '0');
  const absFen = Number(intPart) * 100 + Number(paddedFrac);
  if (!Number.isSafeInteger(absFen)) {
    throw new RangeError(`金额超出安全整数范围: "${input}"`);
  }
  const result = sign * absFen;
  return result === 0 ? 0 : result;
}

/**
 * 校验输入是否为安全整数分
 */
export function assertFen(fen: number): void {
  if (!Number.isSafeInteger(fen)) {
    throw new RangeError(`金额（分）必须为安全整数，实际为: ${fen}`);
  }
}

/**
 * 将整数“分”格式化为两位小数元字符串（如 1250 -> "12.50"，-5 -> "-0.05"）
 */
export function fenToYuan(fen: number): string {
  assertFen(fen);
  const negative = fen < 0;
  const abs = Math.abs(fen);
  const yuan = Math.floor(abs / 100);
  const remainder = abs % 100;
  const formatted = `${yuan}.${remainder.toString().padStart(2, '0')}`;
  return negative ? `-${formatted}` : formatted;
}

/**
 * 将整数“分”格式化为带货币符号的字符串（如 1250 -> "¥12.50"，-1250 -> "-¥12.50"）
 */
export function formatMoney(fen: number): string {
  assertFen(fen);
  if (fen < 0) {
    return `-¥${fenToYuan(Math.abs(fen))}`;
  }
  return `¥${fenToYuan(fen)}`;
}

/**
 * 将比例（数字或字符串，如 0.88、"0.85"、1.5）转为有理数分子/分母（BigInt）
 */
function parseRatioToFraction(ratio: number | string): { num: bigint; den: bigint } {
  const raw = typeof ratio === 'number' ? ratio.toString() : ratio.trim();
  if (typeof ratio === 'number' && !Number.isFinite(ratio)) {
    throw new RangeError(`非法比例值: ${ratio}`);
  }
  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(raw);
  if (!match) {
    throw new RangeError(`非法比例格式: "${ratio}"`);
  }
  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2];
  const fracPart = match[3] ?? '';
  const den = 10n ** BigInt(fracPart.length);
  const num = sign * BigInt(intPart + fracPart);
  return { num, den };
}

/**
 * 使用纯整数（BigInt）计算金额乘以比例，并按指定模式舍入
 * @param fen 金额（分）
 * @param ratio 比例（如 0.88 表示 88 折，0.5 表示 +50%）
 * @param mode 舍入模式：round(四舍五入，默认) | floor(向下取整) | ceil(向上取整)
 */
export function mulFen(fen: number, ratio: number | string, mode: RoundingMode = 'round'): number {
  assertFen(fen);
  const { num, den } = parseRatioToFraction(ratio);
  const product = BigInt(fen) * num;

  if (product === 0n) return 0;

  const isNeg = product < 0n;
  const absProduct = isNeg ? -product : product;
  const quotient = absProduct / den;
  const remainder = absProduct % den;

  if (remainder === 0n) {
    return Number(isNeg ? -quotient : quotient);
  }

  let resultBig: bigint;
  if (mode === 'round') {
    // 传统商业四舍五入（away from zero）
    const rounded = remainder * 2n >= den ? quotient + 1n : quotient;
    resultBig = isNeg ? -rounded : rounded;
  } else if (mode === 'floor') {
    // 向负无穷取整
    resultBig = isNeg ? -(quotient + 1n) : quotient;
  } else {
    // 向正无穷取整
    resultBig = isNeg ? -quotient : quotient + 1n;
  }

  const res = Number(resultBig);
  if (!Number.isSafeInteger(res)) {
    throw new RangeError('金额乘法结果超出安全整数范围');
  }
  return res === 0 ? 0 : res;
}

/**
 * 按千分比折扣率计算金额（如 rate=880 表示 88 折）
 */
export function mulFenByPermille(
  fen: number,
  permille: number,
  mode: RoundingMode = 'round'
): number {
  assertFen(fen);
  if (!Number.isSafeInteger(permille)) {
    throw new RangeError(`千分比必须为整数: ${permille}`);
  }
  const ratioStr = (permille / 1000).toFixed(3);
  return mulFen(fen, ratioStr, mode);
}

/**
 * 抹零计算：返回抹零后的最终应收金额（分）
 * - none: 不抹零
 * - fen: 抹去分位（向下取整到角，如 1239 -> 1230）
 * - jiao: 抹去角和分（向下取整到元，如 1289 -> 1200）
 * - yuan: 四舍五入到元（如 1249 -> 1200，1250 -> 1300）
 */
export function roundOff(fen: number, rule: RoundOffRule): number {
  assertFen(fen);
  if (rule === 'none' || fen === 0) {
    return fen;
  }

  const sign = fen < 0 ? -1 : 1;
  const abs = Math.abs(fen);

  if (rule === 'fen') {
    return sign * (abs - (abs % 10));
  }
  if (rule === 'jiao') {
    return sign * (abs - (abs % 100));
  }
  // yuan: 四舍五入到元（50 分进 1 元）
  const rem = abs % 100;
  const base = abs - rem;
  const rounded = rem >= 50 ? base + 100 : base;
  return sign * rounded;
}
