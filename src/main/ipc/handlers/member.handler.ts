import { dialog } from 'electron';
import { registerHandler } from '@main/ipc/registry';
import { memberService } from '@main/services/member.service';
import { IPC_CHANNELS } from '@shared/ipc';
import { PERMISSIONS } from '@shared/permissions';
import type {
  AdjustBalanceDTO,
  CardTemplateVO,
  CreateMemberDTO,
  CreateRechargeDTO,
  MemberDetailVO,
  MemberImportPreviewVO,
  MemberImportValidRow,
  MemberLevelVO,
  MemberQuery,
  MemberVO,
  RechargeRuleVO,
  RefundMemberCardDTO,
  RevokeRechargeDTO,
  SaveCardTemplateDTO,
  SaveMemberLevelDTO,
  SaveRechargeRuleDTO,
  SellCardDTO,
  UpdateMemberDTO
} from '@shared/member';

export function registerMemberHandlers(): void {
  registerHandler<void, MemberLevelVO[]>(IPC_CHANNELS.MEMBER_LEVEL_LIST, () =>
    memberService.listLevels()
  );

  registerHandler<SaveMemberLevelDTO, MemberLevelVO>(
    IPC_CHANNELS.MEMBER_LEVEL_SAVE,
    (dto, ctx) =>
      memberService.saveLevel(dto, { staffId: ctx.currentStaff!.id, authorizerId: ctx.authorizerId }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ includeDisabled?: boolean }, RechargeRuleVO[]>(
    IPC_CHANNELS.MEMBER_RECHARGE_RULE_LIST,
    (payload) => memberService.listRechargeRules(payload?.includeDisabled ?? false)
  );

  registerHandler<SaveRechargeRuleDTO, RechargeRuleVO>(
    IPC_CHANNELS.MEMBER_RECHARGE_RULE_SAVE,
    (dto, ctx) =>
      memberService.saveRechargeRule(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ includeDisabled?: boolean }, CardTemplateVO[]>(
    IPC_CHANNELS.MEMBER_CARD_TEMPLATE_LIST,
    (payload) => memberService.listCardTemplates(payload?.includeDisabled ?? false)
  );

  registerHandler<SaveCardTemplateDTO, CardTemplateVO>(
    IPC_CHANNELS.MEMBER_CARD_TEMPLATE_SAVE,
    (dto, ctx) =>
      memberService.saveCardTemplate(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<MemberQuery, ReturnType<typeof memberService.list>>(
    IPC_CHANNELS.MEMBER_LIST,
    (query) => memberService.list(query)
  );

  registerHandler<{ keyword: string; limit?: number }, MemberVO[]>(
    IPC_CHANNELS.MEMBER_SEARCH_QUICK,
    (payload) => memberService.searchQuick(payload.keyword, payload.limit ?? 10)
  );

  registerHandler<{ id: number }, MemberDetailVO>(IPC_CHANNELS.MEMBER_DETAIL, (payload) =>
    memberService.detail(payload.id)
  );

  registerHandler<CreateMemberDTO, MemberVO>(
    IPC_CHANNELS.MEMBER_CREATE,
    (dto, ctx) => memberService.create(dto, { staffId: ctx.currentStaff!.id }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<UpdateMemberDTO, MemberVO>(
    IPC_CHANNELS.MEMBER_UPDATE,
    (dto, ctx) => memberService.update(dto, { staffId: ctx.currentStaff!.id }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<CreateRechargeDTO, MemberDetailVO>(
    IPC_CHANNELS.MEMBER_RECHARGE,
    (dto, ctx) => memberService.recharge(dto, { staffId: ctx.currentStaff!.id }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<RevokeRechargeDTO, MemberDetailVO>(
    IPC_CHANNELS.MEMBER_RECHARGE_REVOKE,
    (dto, ctx) =>
      memberService.revokeRecharge(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_REFUND }
  );

  registerHandler<SellCardDTO, MemberDetailVO>(
    IPC_CHANNELS.MEMBER_SELL_CARD,
    (dto, ctx) => memberService.sellCard(dto, { staffId: ctx.currentStaff!.id }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<AdjustBalanceDTO, MemberDetailVO>(
    IPC_CHANNELS.MEMBER_ADJUST_BALANCE,
    (dto, ctx) =>
      memberService.adjustBalance(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.MEMBER_ADJUST_BALANCE }
  );

  registerHandler<RefundMemberCardDTO, { detail: MemberDetailVO; refundedFen: number }>(
    IPC_CHANNELS.MEMBER_REFUND_CARD,
    (dto, ctx) =>
      memberService.refundMemberCard(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.MEMBER_ADJUST_BALANCE }
  );

  registerHandler<void, { filePath: string } | null>(
    IPC_CHANNELS.MEMBER_EXPORT_IMPORT_TEMPLATE,
    async () => {
      const picked = await dialog.showSaveDialog({
        title: '保存老会员导入模板',
        defaultPath: '老会员导入模板.xlsx',
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (picked.canceled || !picked.filePath) return null;
      await memberService.exportMemberImportTemplate(picked.filePath);
      return { filePath: picked.filePath };
    },
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<void, MemberImportPreviewVO | null>(
    IPC_CHANNELS.MEMBER_PREVIEW_IMPORT_EXCEL,
    async () => {
      const picked = await dialog.showOpenDialog({
        title: '选择老会员 Excel 表格',
        properties: ['openFile'],
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (picked.canceled || !picked.filePaths[0]) return null;
      return memberService.previewMembersExcel(picked.filePaths[0]);
    },
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<{ rows: MemberImportValidRow[] }, { imported: number; skipped: number }>(
    IPC_CHANNELS.MEMBER_CONFIRM_IMPORT,
    (payload, ctx) =>
      memberService.confirmImportMembers(payload.rows, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<MemberQuery, { filePath: string } | null>(
    IPC_CHANNELS.MEMBER_EXPORT_EXCEL,
    async (query) => {
      const picked = await dialog.showSaveDialog({
        title: '导出会员列表',
        defaultPath: '会员档案列表.xlsx',
        filters: [{ name: 'Excel 表格', extensions: ['xlsx'] }]
      });
      if (picked.canceled || !picked.filePath) return null;
      await memberService.exportMembersExcel(query, picked.filePath);
      return { filePath: picked.filePath };
    },
    { permission: PERMISSIONS.DATA_EXPORT }
  );
}
