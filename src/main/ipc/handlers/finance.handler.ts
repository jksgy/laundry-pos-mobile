import { dialog } from 'electron';
import { registerHandler } from '@main/ipc/registry';
import { expenseService } from '@main/services/expense.service';
import { operationLogService } from '@main/services/operationLog.service';
import { orderService } from '@main/services/order.service';
import { refundService } from '@main/services/refund.service';
import { shiftService } from '@main/services/shift.service';
import { IPC_CHANNELS, type PageResult } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type {
  AddOrderItemDTO,
  CloseShiftDTO,
  CreateExpenseDTO,
  ExpenseListResultVO,
  ExpenseQuery,
  ExpenseVO,
  OpenShiftDTO,
  RefundItemDTO,
  RefundOrderDTO,
  RefundResultVO,
  ShiftQuery,
  ShiftVO,
  VoidOrderDTO
} from '@shared/finance';
import type { OrderDetailVO, OrderQuery } from '@shared/order';

export function registerFinanceHandlers(): void {
  registerHandler<RefundOrderDTO, RefundResultVO>(
    IPC_CHANNELS.ORDER_REFUND,
    (dto, ctx) =>
      refundService.refund(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_REFUND }
  );

  registerHandler<VoidOrderDTO, RefundResultVO>(
    IPC_CHANNELS.ORDER_VOID,
    (dto, ctx) =>
      refundService.voidOrder(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_VOID }
  );

  registerHandler<RefundItemDTO, RefundResultVO>(
    IPC_CHANNELS.ORDER_REFUND_ITEM,
    (dto, ctx) =>
      refundService.refundSingleItem(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_REFUND }
  );

  registerHandler<AddOrderItemDTO, OrderDetailVO>(
    IPC_CHANNELS.ORDER_ADD_ITEM,
    (dto, ctx) =>
      refundService.addItemToOrder(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_EDIT_PRICE }
  );

  registerHandler<OrderQuery, { filePath: string } | null>(
    IPC_CHANNELS.ORDER_EXPORT_EXCEL,
    async (query, ctx) => {
      const picked = await dialog.showSaveDialog({
        title: '导出订单列表',
        defaultPath: '订单列表.xlsx',
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (picked.canceled || !picked.filePath) return null;
      await orderService.exportOrdersExcel(query, picked.filePath);
      operationLogService.log({
        staffId: ctx.currentStaff?.id,
        action: 'DATA_EXPORT_ORDERS',
        targetType: 'order',
        after: { filePath: picked.filePath },
        remark: `导出订单 Excel：${picked.filePath}`
      });
      return { filePath: picked.filePath };
    },
    { permission: PERMISSIONS.DATA_EXPORT }
  );

  registerHandler<void, ShiftVO | null>(IPC_CHANNELS.SHIFT_CURRENT, (_p, ctx) =>
    shiftService.getCurrent(ctx.currentStaff!.id)
  );

  registerHandler<OpenShiftDTO, ShiftVO>(IPC_CHANNELS.SHIFT_OPEN, (dto, ctx) =>
    shiftService.open(dto, ctx.currentStaff!.id)
  );

  registerHandler<CloseShiftDTO, ShiftVO>(IPC_CHANNELS.SHIFT_CLOSE, (dto, ctx) =>
    shiftService.close(dto, ctx.currentStaff!.id)
  );

  registerHandler<ShiftQuery, PageResult<ShiftVO>>(IPC_CHANNELS.SHIFT_LIST, (query, ctx) =>
    shiftService.list(query, {
      staffId: ctx.currentStaff!.id,
      isManager: ctx.currentStaff!.role === 'manager'
    })
  );

  registerHandler<CreateExpenseDTO, ExpenseVO>(
    IPC_CHANNELS.EXPENSE_CREATE,
    (dto, ctx) => expenseService.create(dto, ctx.currentStaff!.id),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<ExpenseQuery, ExpenseListResultVO>(IPC_CHANNELS.EXPENSE_LIST, (query) =>
    expenseService.list(query)
  );
}
