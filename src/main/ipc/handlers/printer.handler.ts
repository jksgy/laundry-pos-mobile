import { registerHandler } from '@main/ipc/registry';
import { printerService } from '@main/hardware/printer.service';
import { settingService } from '@main/services/setting.service';
import { operationLogService } from '@main/services/operationLog.service';
import { nowDateTime } from '@main/utils/time';
import { IPC_CHANNELS } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type { PrinterConfig, PrintJobVO, SystemPrinterInfo } from '@shared/printer';

export function registerPrinterHandlers(): void {
  registerHandler<void, SystemPrinterInfo[]>(IPC_CHANNELS.PRINTER_LIST, () =>
    printerService.listSystemPrinters()
  );

  registerHandler<void, PrinterConfig>(IPC_CHANNELS.PRINTER_GET_CONFIG, () =>
    printerService.getConfig()
  );

  registerHandler<Partial<PrinterConfig>, PrinterConfig>(
    IPC_CHANNELS.PRINTER_SAVE_CONFIG,
    (patch, ctx) => {
      const saved = printerService.saveConfig(patch);
      operationLogService.log({
        staffId: ctx.currentStaff?.id,
        authorizerId: ctx.authorizerId,
        action: 'PRINTER_CONFIG_UPDATE',
        targetType: 'setting',
        after: saved,
        remark: '修改打印机配置'
      });
      return saved;
    },
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ type: 'receipt' | 'label' }, void>(
    IPC_CHANNELS.PRINTER_TEST,
    async (payload) => {
      const settings = settingService.getAll();
      if (payload.type === 'receipt') {
        await printerService.printReceipt(
          {
            shopName: settings.shopName,
            shopPhone: settings.shopPhone,
            shopAddress: settings.shopAddress,
            orderNo: '2612210000',
            createdAt: nowDateTime(),
            expectedPickupDate: '2026-12-24',
            customerName: '测试顾客',
            customerPhone: '13800138000',
            staffName: '系统测试',
            items: [
              {
                itemNo: '2612210000-01',
                categoryName: '衬衫',
                serviceTypeName: '干洗',
                color: '白色',
                defects: ['测试打印'],
                finalAmount: 1500,
                isUrgent: false
              }
            ],
            originalAmount: 1500,
            discountTotal: 0,
            payableAmount: 1500,
            paidAmount: 1500,
            paySummary: '现金 ¥15.00'
          },
          { enqueueOnFail: false }
        );
      } else {
        await printerService.printLabels(
          [
            {
              itemNo: '2612210000-01',
              orderNo: '2612210000',
              customerName: '测试顾客',
              phoneTail: '8000',
              categoryName: '衬衫',
              serviceTypeName: '干洗',
              color: '白色',
              isUrgent: true,
              expectedPickupDate: '2026-12-24'
            }
          ],
          { enqueueOnFail: false }
        );
      }
    },
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ reason?: string }, void>(
    IPC_CHANNELS.PRINTER_OPEN_CASHBOX,
    async (payload, ctx) => {
      await printerService.openCashbox();
      operationLogService.log({
        staffId: ctx.currentStaff?.id,
        action: 'CASHBOX_OPEN_MANUAL',
        targetType: 'hardware',
        remark: payload?.reason || '手动打开钱箱'
      });
    }
  );

  registerHandler<void, PrintJobVO[]>(IPC_CHANNELS.PRINTER_QUEUE_LIST, () =>
    printerService.listQueue()
  );

  registerHandler<{ jobId: string }, { printed: boolean }>(
    IPC_CHANNELS.PRINTER_RETRY_JOB,
    (payload) => printerService.retryJob(payload.jobId)
  );

  registerHandler<{ jobId: string }, void>(IPC_CHANNELS.PRINTER_CLEAR_JOB, (payload) =>
    printerService.clearJob(payload.jobId)
  );
}
