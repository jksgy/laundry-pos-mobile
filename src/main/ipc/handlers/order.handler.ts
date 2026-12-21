import { registerHandler } from '@main/ipc/registry';
import { orderService } from '@main/services/order.service';
import { memberService } from '@main/services/member.service';
import { photoService } from '@main/services/photo.service';
import { settingService } from '@main/services/setting.service';
import { printerService } from '@main/hardware/printer.service';
import { operationLogService } from '@main/services/operationLog.service';
import { authService } from '@main/services/auth.service';
import { AppError, ERROR_CODES, IPC_CHANNELS } from '@shared/ipc';
import { hasPermission, PERMISSIONS } from '@shared/permissions';
import { formatMoney } from '@shared/money';
import type { CreateOrderDTO, OrderDetailVO, OrderQuery, SaveHeldOrderDTO } from '@shared/order';
import type { LabelPrintItem, ReceiptPrintData } from '@shared/printer';

const PAY_METHOD_LABELS: Record<string, string> = {
  cash: '现金',
  wechat: '微信',
  alipay: '支付宝',
  balance: '会员余额'
};

export function buildReceiptDataFromOrder(
  detail: OrderDetailVO,
  isReprint = false
): ReceiptPrintData {
  const settings = settingService.getAll();
  const paySummary =
    detail.payments.length === 0
      ? '取衣时付'
      : detail.payments
          .filter((p) => p.direction === 'in')
          .map((p) => `${PAY_METHOD_LABELS[p.payMethod] ?? p.payMethod} ${formatMoney(p.amount)}`)
          .join(' + ');

  let memberBalanceAfter: number | null = null;
  let memberCardSummaries: string[] | undefined;
  if (detail.memberId) {
    try {
      const mDetail = memberService.detail(detail.memberId);
      memberBalanceAfter = mDetail.totalBalance;
      const usedCardIds = new Set(
        detail.items.map((i) => i.memberCardId).filter((id): id is number => Boolean(id))
      );
      if (usedCardIds.size > 0) {
        memberCardSummaries = mDetail.cards
          .filter((c) => usedCardIds.has(c.id))
          .map((c) => `${c.name} 剩${c.remainingTimes}次`);
      }
    } catch {
      // 会员信息查询失败不阻塞打印
    }
  }

  return {
    shopName: settings.shopName,
    shopPhone: settings.shopPhone,
    shopAddress: settings.shopAddress,
    orderNo: detail.orderNo,
    createdAt: detail.createdAt,
    expectedPickupDate: detail.expectedPickupDate,
    customerName: detail.customerName,
    customerPhone: detail.customerPhone,
    staffName: detail.staffName,
    items: detail.items.map((it) => ({
      itemNo: it.itemNo,
      categoryName: it.categoryName,
      serviceTypeName: it.serviceTypeName,
      color: it.color,
      defects: it.defects,
      finalAmount: it.finalAmount,
      isUrgent: it.isUrgent
    })),
    originalAmount: detail.originalAmount,
    discountTotal:
      detail.memberDiscountAmount +
      detail.orderDiscountAmount +
      detail.cardDeductAmount +
      detail.pointsDeductAmount,
    payableAmount: detail.payableAmount,
    paidAmount: detail.paidAmount,
    paySummary,
    memberBalanceAfter,
    memberCardSummaries,
    isReprint
  };
}

export function buildLabelItemsFromOrder(detail: OrderDetailVO): LabelPrintItem[] {
  const phoneTail = detail.customerPhone ? detail.customerPhone.slice(-4) : '';
  return detail.items.map((it) => ({
    itemNo: it.itemNo,
    orderNo: detail.orderNo,
    customerName: detail.customerName,
    phoneTail,
    categoryName: it.categoryName,
    serviceTypeName: it.serviceTypeName,
    color: it.color,
    isUrgent: it.isUrgent,
    expectedPickupDate: detail.expectedPickupDate
  }));
}

export function registerOrderHandlers(): void {
  registerHandler<{ dataUrl: string; tempKey: string; seq: number }, { relativePath: string }>(
    IPC_CHANNELS.PHOTO_SAVE,
    (payload) => photoService.savePhoto(payload.dataUrl, payload.tempKey, payload.seq),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<{ relativePath: string }, { dataUrl: string }>(
    IPC_CHANNELS.PHOTO_READ_BASE64,
    (payload) => photoService.readPhotoBase64(payload.relativePath)
  );

  registerHandler(IPC_CHANNELS.HELD_LIST, () => orderService.listHeld(), {
    permission: PERMISSIONS.ORDER_CREATE
  });

  registerHandler<SaveHeldOrderDTO, ReturnType<typeof orderService.saveHeld>>(
    IPC_CHANNELS.HELD_SAVE,
    (dto, ctx) => orderService.saveHeld(dto, ctx.currentStaff!.id),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<{ id: number }, void>(
    IPC_CHANNELS.HELD_DELETE,
    (payload) => orderService.deleteHeld(payload.id),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<CreateOrderDTO, { order: OrderDetailVO; printQueued: boolean }>(
    IPC_CHANNELS.ORDER_CREATE,
    async (dto, ctx) => {
      const staff = ctx.currentStaff!;
      let authorizerId = ctx.authorizerId;

      // 若包含人工改价或整单优惠，验证相应权限或一次性授权令牌
      const hasPriceEdit = dto.items.some((i) => i.priceEdited);
      const hasDiscount =
        (dto.orderDiscountFen ?? 0) > 0 || (dto.orderDiscountPermille ?? 1000) < 1000;

      if (hasPriceEdit && !hasPermission(staff.role, staff.permissions, PERMISSIONS.ORDER_EDIT_PRICE)) {
        if (!dto.authToken) {
          throw new AppError(ERROR_CODES.AUTH_004, '修改单价需要店长授权');
        }
        authorizerId = authService.consumeAuthToken(
          dto.authToken,
          PERMISSIONS.ORDER_EDIT_PRICE
        ).authorizerId;
      } else if (
        hasDiscount &&
        !hasPermission(staff.role, staff.permissions, PERMISSIONS.ORDER_DISCOUNT)
      ) {
        if (!dto.authToken) {
          throw new AppError(ERROR_CODES.AUTH_004, '整单优惠需要店长授权');
        }
        authorizerId = authService.consumeAuthToken(
          dto.authToken,
          PERMISSIONS.ORDER_DISCOUNT
        ).authorizerId;
      }

      const detail = orderService.create(dto, {
        staffId: staff.id,
        authorizerId
      });

      // 自动打印（失败不回滚订单，转入待打印队列）
      let printQueued = false;
      const printerCfg = printerService.getConfig();
      if (printerCfg.autoPrintOnOrder) {
        const receiptRes = await printerService.printReceipt(buildReceiptDataFromOrder(detail, false));
        const labelRes = await printerService.printLabels(buildLabelItemsFromOrder(detail));
        if (!receiptRes.printed || !labelRes.printed) {
          printQueued = true;
        }
      }

      // 现金支付自动开钱箱
      const hasCash = dto.payments.some((p) => p.payMethod === 'cash' && p.amount > 0);
      if (hasCash && printerCfg.autoOpenCashboxOnCash) {
        void printerService.openCashbox().catch(() => {
          // 钱箱指令失败不阻塞开单
        });
      }

      return { order: detail, printQueued };
    },
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<OrderQuery, ReturnType<typeof orderService.list>>(
    IPC_CHANNELS.ORDER_LIST,
    (query) => orderService.list(query)
  );

  registerHandler<{ id?: number; orderNo?: string }, OrderDetailVO>(
    IPC_CHANNELS.ORDER_DETAIL,
    (params) => orderService.detail(params)
  );

  registerHandler<{ orderId: number; isReprint?: boolean }, { printed: boolean; jobId?: string }>(
    IPC_CHANNELS.PRINTER_PRINT_RECEIPT,
    async (payload, ctx) => {
      const detail = orderService.detail({ id: payload.orderId });
      const res = await printerService.printReceipt(
        buildReceiptDataFromOrder(detail, payload.isReprint ?? true)
      );
      if (payload.isReprint !== false) {
        operationLogService.log({
          staffId: ctx.currentStaff?.id,
          action: 'ORDER_REPRINT_RECEIPT',
          targetType: 'order',
          targetId: detail.orderNo,
          remark: `重打顾客小票：${detail.orderNo}`
        });
      }
      return res;
    }
  );

  registerHandler<{ orderId: number; itemIds?: number[]; isReprint?: boolean }, { printed: boolean; jobId?: string }>(
    IPC_CHANNELS.PRINTER_PRINT_LABELS,
    async (payload, ctx) => {
      const detail = orderService.detail({ id: payload.orderId });
      let labels = buildLabelItemsFromOrder(detail);
      if (payload.itemIds && payload.itemIds.length > 0) {
        const idSet = new Set(payload.itemIds);
        const targetNos = new Set(
          detail.items.filter((i) => idSet.has(i.id)).map((i) => i.itemNo)
        );
        labels = labels.filter((l) => targetNos.has(l.itemNo));
      }
      const res = await printerService.printLabels(labels);
      if (payload.isReprint !== false) {
        operationLogService.log({
          staffId: ctx.currentStaff?.id,
          action: 'ORDER_REPRINT_LABELS',
          targetType: 'order',
          targetId: detail.orderNo,
          remark: `重打衣物标签 ${labels.length} 张：${detail.orderNo}`
        });
      }
      return res;
    }
  );
}
