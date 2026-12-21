import { describe, it, expect } from 'vitest';
import { yuanToFen, fenToYuan, formatMoney, mulFen, mulFenByPermille, roundOff } from '@shared/money';

describe('shared/money 金额工具（整数分运算）', () => {
  describe('yuanToFen 基础与经典浮点陷阱', () => {
    it('应正确处理 0.1 + 0.2 等浮点精度问题', () => {
      const sum = yuanToFen(0.1) + yuanToFen(0.2);
      expect(sum).toBe(30);
      expect(fenToYuan(sum)).toBe('0.30');
    });

    it('应避免 19.99 * 100 浮点误差', () => {
      expect(yuanToFen(19.99)).toBe(1999);
      expect(yuanToFen('19.99')).toBe(1999);
    });

    it('应正确解析整数、一位小数、两位小数字符串', () => {
      expect(yuanToFen('15')).toBe(1500);
      expect(yuanToFen('15.5')).toBe(1550);
      expect(yuanToFen('0.01')).toBe(1);
      expect(yuanToFen('0')).toBe(0);
      expect(yuanToFen(' 12.34 ')).toBe(1234);
    });

    it('应正确处理负数与 -0', () => {
      expect(yuanToFen(-12.5)).toBe(-1250);
      expect(yuanToFen('-0.05')).toBe(-5);
      expect(Object.is(yuanToFen('-0.00'), 0)).toBe(true);
    });

    it('超过两位小数时应按第三位四舍五入', () => {
      expect(yuanToFen('12.344')).toBe(1234);
      expect(yuanToFen('12.345')).toBe(1235);
      expect(yuanToFen('-12.345')).toBe(-1235);
    });

    it('应支持大额金额且不丢精度', () => {
      expect(yuanToFen('99999999.99')).toBe(9999999999);
    });

    it('非法格式或非有限数字应抛出异常', () => {
      expect(() => yuanToFen('')).toThrow();
      expect(() => yuanToFen('abc')).toThrow();
      expect(() => yuanToFen('12.3.4')).toThrow();
      expect(() => yuanToFen(Number.NaN)).toThrow();
      expect(() => yuanToFen(Number.POSITIVE_INFINITY)).toThrow();
    });
  });

  describe('fenToYuan 与 formatMoney', () => {
    it('正数与 0 格式化正确', () => {
      expect(fenToYuan(0)).toBe('0.00');
      expect(fenToYuan(5)).toBe('0.05');
      expect(fenToYuan(50)).toBe('0.50');
      expect(fenToYuan(1250)).toBe('12.50');
    });

    it('负数格式化正确', () => {
      expect(fenToYuan(-5)).toBe('-0.05');
      expect(fenToYuan(-1250)).toBe('-12.50');
    });

    it('formatMoney 应带人民币符号且负号在前', () => {
      expect(formatMoney(0)).toBe('¥0.00');
      expect(formatMoney(1250)).toBe('¥12.50');
      expect(formatMoney(-1250)).toBe('-¥12.50');
    });

    it('传入非整数分时应抛错', () => {
      expect(() => fenToYuan(12.5)).toThrow();
      expect(() => formatMoney(0.1)).toThrow();
    });
  });

  describe('mulFen 比例乘法与舍入模式', () => {
    it('四舍五入模式（默认）计算折扣正确', () => {
      expect(mulFen(1000, 0.88)).toBe(880);
      expect(mulFen(333, 0.5, 'round')).toBe(167); // 166.5 -> 167
      expect(mulFen(331, 0.5, 'round')).toBe(166); // 165.5 -> 166
      expect(mulFen(100, 0.333, 'round')).toBe(33); // 33.3 -> 33
    });

    it('向下取整（floor）模式正确', () => {
      expect(mulFen(333, 0.5, 'floor')).toBe(166);
      expect(mulFen(100, 0.339, 'floor')).toBe(33);
      expect(mulFen(-333, 0.5, 'floor')).toBe(-167);
    });

    it('向上取整（ceil）模式正确', () => {
      expect(mulFen(333, 0.5, 'ceil')).toBe(167);
      expect(mulFen(100, 0.331, 'ceil')).toBe(34);
      expect(mulFen(-333, 0.5, 'ceil')).toBe(-166);
    });

    it('乘数为 0 或金额为 0 应返回 0', () => {
      expect(mulFen(0, 0.88)).toBe(0);
      expect(mulFen(1500, 0)).toBe(0);
    });

    it('支持加价比例（如加急 +50% -> 1.5）', () => {
      expect(mulFen(1500, 1.5)).toBe(2250);
      expect(mulFen(3500, '0.5')).toBe(1750);
    });

    it('大额乘法借助 BigInt 不溢出', () => {
      expect(mulFen(1000000000, '0.885')).toBe(885000000);
    });

    it('mulFenByPermille 千分比计算正确', () => {
      expect(mulFenByPermille(2500, 880)).toBe(2200);
      expect(mulFenByPermille(1500, 850)).toBe(1275);
    });
  });

  describe('roundOff 抹零规则', () => {
    it('none 规则保持不变', () => {
      expect(roundOff(1289, 'none')).toBe(1289);
      expect(roundOff(0, 'none')).toBe(0);
    });

    it('fen 规则抹去分位（向下到角）', () => {
      expect(roundOff(1289, 'fen')).toBe(1280);
      expect(roundOff(1280, 'fen')).toBe(1280);
      expect(roundOff(9, 'fen')).toBe(0);
    });

    it('jiao 规则抹去角与分（向下到元）', () => {
      expect(roundOff(1289, 'jiao')).toBe(1200);
      expect(roundOff(1200, 'jiao')).toBe(1200);
      expect(roundOff(99, 'jiao')).toBe(0);
    });

    it('yuan 规则四舍五入到元', () => {
      expect(roundOff(1249, 'yuan')).toBe(1200);
      expect(roundOff(1250, 'yuan')).toBe(1300);
      expect(roundOff(1299, 'yuan')).toBe(1300);
      expect(roundOff(-1250, 'yuan')).toBe(-1300);
    });
  });
});
