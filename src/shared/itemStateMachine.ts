import type { ItemStatus, OrderStatus } from './order';

export const ITEM_STATUS_LABELS: Record<ItemStatus, string> = {
  RECEIVED: '已收衣',
  WASHING: '清洗中',
  DONE: '已完成',
  PICKED: '已取走',
  REWASH: '返洗中',
  EXCEPTION: '异常',
  VOIDED: '已作废'
};

/**
 * 衣物状态机允许转换表（显式声明）
 * - RECEIVED 必须先进入 WASHING，再进入 DONE，防止漏扫工序
 * - DONE 可流转至 PICKED 或 REWASH
 * - REWASH 完成后回到 DONE
 * - PICKED 可在规定天数内转 REWASH
 * - 任意未取走状态均可转 EXCEPTION / VOIDED
 */
export const ITEM_ALLOWED_TRANSITIONS: Record<ItemStatus, readonly ItemStatus[]> = {
  RECEIVED: ['WASHING', 'EXCEPTION', 'VOIDED'],
  WASHING: ['DONE', 'EXCEPTION', 'VOIDED'],
  DONE: ['PICKED', 'REWASH', 'EXCEPTION', 'VOIDED'],
  REWASH: ['DONE', 'EXCEPTION', 'VOIDED'],
  PICKED: ['REWASH'],
  EXCEPTION: ['WASHING', 'DONE', 'PICKED', 'VOIDED'],
  VOIDED: []
};

export function canTransition(from: ItemStatus, to: ItemStatus): boolean {
  if (from === to) return false;
  return ITEM_ALLOWED_TRANSITIONS[from].includes(to);
}

export function getTransitionErrorReason(from: ItemStatus, to: ItemStatus): string {
  if (from === to) {
    return `当前衣物已处于「${ITEM_STATUS_LABELS[from]}」状态，无需重复操作`;
  }
  if (from === 'RECEIVED' && to === 'DONE') {
    return '当前衣物处于「已收衣」状态，需先流转至「清洗中」后才能标记「已完成」';
  }
  if (from === 'VOIDED') {
    return '已作废衣物不允许再变更状态';
  }
  if (from === 'PICKED' && to !== 'REWASH') {
    return '已取走衣物仅支持登记「返洗」';
  }
  return `不允许从「${ITEM_STATUS_LABELS[from]}」直接流转到「${ITEM_STATUS_LABELS[to]}」`;
}

/**
 * 订单状态派生纯函数：
 * - 作废订单固定返回 voided
 * - 全部有效衣物均已取走（或全作废且无进行中）→ completed
 * - 部分已取走 → partial_picked
 * - 其余情况 → in_progress
 */
export function deriveOrderStatus(
  items: Array<{ status: ItemStatus }>,
  isOrderVoided = false
): OrderStatus {
  if (isOrderVoided) return 'voided';
  const activeItems = items.filter((i) => i.status !== 'VOIDED');
  if (activeItems.length === 0) return 'voided';

  const pickedCount = activeItems.filter((i) => i.status === 'PICKED').length;
  if (pickedCount === activeItems.length) return 'completed';
  if (pickedCount > 0) return 'partial_picked';
  return 'in_progress';
}
