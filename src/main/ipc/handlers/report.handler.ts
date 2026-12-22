import { dialog } from 'electron';
import dayjs from 'dayjs';
import { registerHandler } from '@main/ipc/registry';
import { consumableService } from '@main/services/consumable.service';
import { demoDataService } from '@main/services/demoData.service';
import { migrationExportService } from '@main/services/migrationExport.service';
import { operationLogService } from '@main/services/operationLog.service';
import { reportService } from '@main/services/report.service';
import { IPC_CHANNELS } from '@shared/ipc';
import { hasPermission, PERMISSIONS } from '@shared/permissions';
import type {
  BusinessSummaryVO,
  CategoryStatVO,
  ConsumableStockChangeDTO,
  ConsumableVO,
  DailyTrendPointVO,
  DashboardVO,
  DemoDataResultVO,
  ExpenseReportVO,
  MemberReportVO,
  PayMethodStatVO,
  ProfitReportVO,
  ReportRangeQuery,
  SaveConsumableDTO,
  ServiceStatVO,
  StaffStatVO
} from '@shared/report';

export function registerReportHandlers(): void {
  registerHandler<void, DashboardVO>(IPC_CHANNELS.REPORT_DASHBOARD, () =>
    reportService.dashboard()
  );

  registerHandler<ReportRangeQuery, BusinessSummaryVO>(
    IPC_CHANNELS.REPORT_SUMMARY,
    (range) => reportService.businessSummary(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, PayMethodStatVO[]>(
    IPC_CHANNELS.REPORT_BY_PAY_METHOD,
    (range) => reportService.byPayMethod(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, CategoryStatVO[]>(
    IPC_CHANNELS.REPORT_BY_CATEGORY,
    (range) => reportService.byCategory(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, ServiceStatVO[]>(
    IPC_CHANNELS.REPORT_BY_SERVICE,
    (range) => reportService.byService(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, StaffStatVO[]>(
    IPC_CHANNELS.REPORT_BY_STAFF,
    (range) => reportService.byStaff(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, MemberReportVO>(
    IPC_CHANNELS.REPORT_MEMBER_STATS,
    (range) => reportService.memberStats(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, ExpenseReportVO>(
    IPC_CHANNELS.REPORT_EXPENSE_STATS,
    (range) => reportService.expenseStats(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, ProfitReportVO>(
    IPC_CHANNELS.REPORT_PROFIT,
    (range) => reportService.profit(range),
    { permission: PERMISSIONS.REPORT_PROFIT }
  );

  registerHandler<ReportRangeQuery, DailyTrendPointVO[]>(
    IPC_CHANNELS.REPORT_DAILY_TREND,
    (range) => reportService.dailyTrend(range),
    { permission: PERMISSIONS.REPORT_VIEW }
  );

  registerHandler<ReportRangeQuery, { filePath: string } | null>(
    IPC_CHANNELS.REPORT_EXPORT_EXCEL,
    async (range, ctx) => {
      const picked = await dialog.showSaveDialog({
        title: '导出营业统计报表',
        defaultPath: `营业报表_${range.startDate}_${range.endDate}.xlsx`,
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (picked.canceled || !picked.filePath) return null;
      const canProfit = hasPermission(
        ctx.currentStaff!.role,
        ctx.currentStaff!.permissions,
        PERMISSIONS.REPORT_PROFIT
      );
      await reportService.exportReportExcel(range, picked.filePath, canProfit);
      operationLogService.log({
        staffId: ctx.currentStaff?.id,
        action: 'DATA_EXPORT_REPORT',
        targetType: 'report',
        after: { range, filePath: picked.filePath },
        remark: `导出多 Sheet 营业报表：${range.startDate} ~ ${range.endDate}`
      });
      return { filePath: picked.filePath };
    },
    { permission: PERMISSIONS.DATA_EXPORT }
  );

  registerHandler<void, ConsumableVO[]>(IPC_CHANNELS.CONSUMABLE_LIST, () =>
    consumableService.list()
  );

  registerHandler<SaveConsumableDTO, ConsumableVO>(
    IPC_CHANNELS.CONSUMABLE_SAVE,
    (dto, ctx) => consumableService.save(dto, ctx.currentStaff!.id),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<ConsumableStockChangeDTO, ConsumableVO>(
    IPC_CHANNELS.CONSUMABLE_CHANGE_STOCK,
    (dto, ctx) => consumableService.changeStock(dto, ctx.currentStaff!.id),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<void, { filePath: string; fileSize: number } | null>(
    IPC_CHANNELS.MIGRATION_EXPORT,
    async (_p, ctx) => {
      const stamp = dayjs().format('YYYYMMDD-HHmmss');
      const picked = await dialog.showSaveDialog({
        title: '导出迁移数据包（JSON + 照片）',
        defaultPath: `laundry-migration-${stamp}.zip`,
        filters: [{ name: '迁移数据包 (ZIP)', extensions: ['zip'] }]
      });
      if (picked.canceled || !picked.filePath) return null;
      const res = migrationExportService.exportPackage(picked.filePath, ctx.currentStaff!.id);
      return { filePath: res.filePath, fileSize: res.fileSize };
    },
    { permission: PERMISSIONS.BACKUP_RESTORE }
  );

  registerHandler<{ mode: 'demo' | 'perf' }, DemoDataResultVO>(
    IPC_CHANNELS.DEMO_GENERATE,
    (payload, ctx) => demoDataService.generate(payload.mode, ctx.currentStaff!.id),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );
}
