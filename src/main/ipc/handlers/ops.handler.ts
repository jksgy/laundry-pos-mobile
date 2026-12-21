import { registerHandler } from '@main/ipc/registry';
import { authService } from '@main/services/auth.service';
import { itemService } from '@main/services/item.service';
import { pickupService } from '@main/services/pickup.service';
import { rackService } from '@main/services/rack.service';
import { AppError, ERROR_CODES, IPC_CHANNELS, type PageResult } from '@shared/ipc';
import { hasPermission, PERMISSIONS } from '@shared/permissions';
import type {
  ExecutePickupDTO,
  ExecutePickupResultVO,
  GenerateRacksDTO,
  HomeRemindersVO,
  ItemDetailVO,
  ItemListQuery,
  ItemListVO,
  PickupSearchResultVO,
  RackVO,
  RegisterExceptionDTO,
  RewashItemDTO,
  TransitionItemsDTO,
  TransitionResultItem
} from '@shared/ops';

export function registerOpsHandlers(): void {
  registerHandler<void, RackVO[]>(IPC_CHANNELS.RACK_LIST, () => rackService.list());

  registerHandler<GenerateRacksDTO, { created: number; total: number }>(
    IPC_CHANNELS.RACK_GENERATE,
    (dto, ctx) =>
      rackService.generate(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.SETTING_MANAGE }
  );

  registerHandler<ItemListQuery, PageResult<ItemListVO>>(IPC_CHANNELS.ITEM_LIST, (query) =>
    itemService.list(query)
  );

  registerHandler<{ id?: number; itemNo?: string }, ItemDetailVO>(
    IPC_CHANNELS.ITEM_DETAIL,
    (params) => itemService.detail(params)
  );

  registerHandler<TransitionItemsDTO, TransitionResultItem[]>(
    IPC_CHANNELS.ITEM_TRANSITION,
    (dto, ctx) =>
      itemService.transition(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<{ itemId: number; rackNo: string }, ItemDetailVO>(
    IPC_CHANNELS.ITEM_ASSIGN_RACK,
    (payload, ctx) =>
      itemService.assignRack(payload.itemId, payload.rackNo, {
        staffId: ctx.currentStaff!.id
      }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<RewashItemDTO, ItemDetailVO>(
    IPC_CHANNELS.ITEM_REWASH,
    (dto, ctx) => itemService.registerRewash(dto, { staffId: ctx.currentStaff!.id }),
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<RegisterExceptionDTO, ItemDetailVO>(
    IPC_CHANNELS.ITEM_EXCEPTION,
    (dto, ctx) =>
      itemService.registerException(dto, {
        staffId: ctx.currentStaff!.id,
        authorizerId: ctx.authorizerId
      }),
    { permission: PERMISSIONS.ORDER_VOID }
  );

  registerHandler<{ keyword: string }, PickupSearchResultVO>(
    IPC_CHANNELS.PICKUP_SEARCH,
    (payload) => pickupService.search(payload.keyword)
  );

  registerHandler<ExecutePickupDTO, ExecutePickupResultVO>(
    IPC_CHANNELS.PICKUP_EXECUTE,
    (dto, ctx) => {
      const staff = ctx.currentStaff!;
      let authorizerId = ctx.authorizerId;

      // 强制取走未完成衣物或减免保管费需店长授权
      if (
        dto.forceUnfinished &&
        !hasPermission(staff.role, staff.permissions, PERMISSIONS.ORDER_VOID)
      ) {
        if (!dto.authToken) {
          throw new AppError(ERROR_CODES.AUTH_004, '强制取走未完成衣物需要店长授权');
        }
        authorizerId = authService.consumeAuthToken(
          dto.authToken,
          PERMISSIONS.ORDER_VOID
        ).authorizerId;
      } else if (
        (dto.waiveStorageFeeFen ?? 0) > 0 &&
        !hasPermission(staff.role, staff.permissions, PERMISSIONS.ORDER_DISCOUNT)
      ) {
        if (!dto.authToken) {
          throw new AppError(ERROR_CODES.AUTH_004, '减免超期保管费需要店长授权');
        }
        authorizerId = authService.consumeAuthToken(
          dto.authToken,
          PERMISSIONS.ORDER_DISCOUNT
        ).authorizerId;
      }

      return pickupService.executePickup(dto, {
        staffId: staff.id,
        authorizerId
      });
    },
    { permission: PERMISSIONS.ORDER_CREATE }
  );

  registerHandler<void, HomeRemindersVO>(IPC_CHANNELS.HOME_REMINDERS, () =>
    itemService.getHomeReminders()
  );
}
