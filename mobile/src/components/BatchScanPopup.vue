<template>
  <van-popup
    :show="show"
    position="bottom"
    round
    :style="{ height: '90%' }"
    @update:show="emit('update:show', $event)"
    @opened="startScanner"
    @closed="stopScanner"
  >
    <div class="batch-sheet">
      <div class="sheet-head">
        <span>后场批量连扫</span>
        <van-icon name="cross" size="22" @click="emit('update:show', false)" />
      </div>

      <!-- 连扫目标动作切换 -->
      <div class="action-bar">
        <button
          type="button"
          class="act-btn"
          :class="{ active: targetStatus === 'DONE' }"
          @click="targetStatus = 'DONE'"
        >
          连扫完工上架（自动分架）
        </button>
        <button
          type="button"
          class="act-btn"
          :class="{ active: targetStatus === 'WASHING' }"
          @click="targetStatus = 'WASHING'"
        >
          连扫开始洗护
        </button>
      </div>

      <!-- 摄像头扫码区 -->
      <div id="batch-barcode-reader" class="reader-box"></div>

      <!-- 最新一次扫码大字播报横幅 -->
      <div v-if="lastBanner" class="banner" :class="lastBanner.ok ? 'ok' : 'fail'">
        <div class="banner-main">{{ lastBanner.headline }}</div>
        <div class="banner-sub">{{ lastBanner.detail }}</div>
      </div>

      <!-- 手动输入 / 扫码 PDA 回车兜底 -->
      <div class="manual-row">
        <van-field
          v-model="manualCode"
          placeholder="也可手动输入或 PDA 扫入衣物编号后回车"
          clearable
          class="manual-input"
          @keyup.enter="submitManualCode"
        />
        <van-button type="primary" size="small" :loading="processing" @click="submitManualCode">
          执行
        </van-button>
      </div>

      <!-- 本次连扫记录 -->
      <div class="log-head">
        <span>本次连扫记录（成功 {{ successCount }} / 失败 {{ failCount }}）</span>
        <van-button v-if="records.length > 0" size="mini" plain @click="records = []">清空</van-button>
      </div>

      <div class="log-list">
        <div
          v-for="rec in records"
          :key="rec.uid"
          class="log-item"
          :class="rec.ok ? 'ok' : 'fail'"
        >
          <div class="log-left">
            <div class="log-code">{{ rec.code }} · {{ rec.categoryName || '未识别' }}</div>
            <div class="log-msg">{{ rec.message }}</div>
          </div>
          <div class="log-right">
            <span v-if="rec.rackNo" class="rack-pill">{{ rec.rackNo }}</span>
            <van-tag :type="rec.ok ? 'success' : 'danger'" size="medium">
              {{ rec.ok ? '成功' : '失败' }}
            </van-tag>
          </div>
        </div>
        <div v-if="records.length === 0" class="empty-tip">
          对准衣物水洗标连续扫描，系统自动流转并播报架位号，无需关闭摄像头
        </div>
      </div>
    </div>
  </van-popup>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue';
import { showFailToast } from 'vant';
import { Html5Qrcode } from 'html5-qrcode';
import { IPC_CHANNELS } from '@shared/ipc';
import type { TransitionResultItem } from '@shared/ops';
import { mobileApi } from '@/api/client';

interface ScanRecord {
  uid: string;
  code: string;
  ok: boolean;
  categoryName: string;
  rackNo: string | null;
  message: string;
}

defineProps<{
  show: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:show', val: boolean): void;
  (e: 'changed'): void;
}>();

const targetStatus = ref<'DONE' | 'WASHING'>('DONE');
const manualCode = ref('');
const processing = ref(false);
const records = ref<ScanRecord[]>([]);
const lastBanner = ref<{ ok: boolean; headline: string; detail: string } | null>(null);

const successCount = computed(() => records.value.filter((r) => r.ok).length);
const failCount = computed(() => records.value.filter((r) => !r.ok).length);

let qr: Html5Qrcode | null = null;
const recentScanMap = new Map<string, number>();

function playBeep(ok: boolean): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = ok ? 'sine' : 'square';
    osc.frequency.value = ok ? 920 : 280;
    gain.gain.value = 0.14;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.11 : 0.24));
    osc.onended = () => {
      void ctx.close();
    };
  } catch {
    // ignore audio error
  }
}

async function handleCode(raw: string): Promise<void> {
  const code = raw.trim();
  if (!code || processing.value) return;

  const now = Date.now();
  const prev = recentScanMap.get(code) ?? 0;
  if (now - prev < 1800) {
    return; // 防止同一条码 1.8 秒内重复触发
  }
  recentScanMap.set(code, now);

  processing.value = true;
  try {
    const res = await mobileApi.rpc<TransitionResultItem[]>(IPC_CHANNELS.ITEM_TRANSITION, {
      itemNos: [code],
      toStatus: targetStatus.value
    });
    const first = res[0];
    if (first && first.ok) {
      if (navigator.vibrate) navigator.vibrate(70);
      playBeep(true);
      const headline =
        targetStatus.value === 'DONE'
          ? first.rackNo
            ? `✅ 已上架 · 架位 ${first.rackNo}`
            : '✅ 已完工待取'
          : '✅ 已开始洗护';
      lastBanner.value = {
        ok: true,
        headline,
        detail: `${first.itemNo} · ${first.categoryName}（${first.customerName}）`
      };
      records.value.unshift({
        uid: `${now}-${code}`,
        code: first.itemNo,
        ok: true,
        categoryName: first.categoryName,
        rackNo: first.rackNo,
        message: first.rackNo ? `上架至 ${first.rackNo} · ${first.customerName}` : first.message
      });
      emit('changed');
    } else {
      if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
      playBeep(false);
      const msg = first?.message || '未找到该衣物或当前状态不可流转';
      lastBanner.value = {
        ok: false,
        headline: '❌ 流转失败',
        detail: `${code}：${msg}`
      };
      records.value.unshift({
        uid: `${now}-${code}`,
        code,
        ok: false,
        categoryName: first?.categoryName || '',
        rackNo: null,
        message: msg
      });
    }
  } catch (err) {
    if (navigator.vibrate) navigator.vibrate([80, 60, 80]);
    playBeep(false);
    const msg = (err as Error).message || '请求失败';
    lastBanner.value = { ok: false, headline: '❌ 操作异常', detail: `${code}：${msg}` };
    records.value.unshift({
      uid: `${now}-${code}`,
      code,
      ok: false,
      categoryName: '',
      rackNo: null,
      message: msg
    });
  } finally {
    processing.value = false;
  }
}

async function submitManualCode(): Promise<void> {
  const code = manualCode.value.trim();
  if (!code) return;
  manualCode.value = '';
  recentScanMap.delete(code);
  await handleCode(code);
}

async function startScanner(): Promise<void> {
  lastBanner.value = null;
  try {
    qr = new Html5Qrcode('batch-barcode-reader');
    await qr.start(
      { facingMode: 'environment' },
      { fps: 12, qrbox: { width: 250, height: 140 } },
      (decodedText) => {
        if (decodedText) {
          void handleCode(decodedText);
        }
      },
      () => undefined
    );
  } catch (err) {
    showFailToast(`摄像头未就绪，可使用下方手动/PDA输入：${(err as Error).message}`);
  }
}

async function stopScanner(): Promise<void> {
  if (!qr) return;
  try {
    if (qr.isScanning) {
      await qr.stop();
    }
    qr.clear();
  } catch {
    // ignore
  }
  qr = null;
}

onBeforeUnmount(() => {
  void stopScanner();
});
</script>

<style scoped>
.batch-sheet {
  padding: 14px 14px 16px;
  height: 100%;
  display: flex;
  flex-direction: column;
  background: var(--bg-page);
}

.sheet-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 16px;
  font-weight: 700;
  margin-bottom: 10px;
}

.action-bar {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 10px;
}

.act-btn {
  height: 36px;
  border: 1.5px solid #cbd5e1;
  border-radius: 10px;
  background: #ffffff;
  font-size: 13px;
  font-weight: 600;
  color: #475569;
}

.act-btn.active {
  border-color: #0f766e;
  background: #0f766e;
  color: #ffffff;
}

.reader-box {
  width: 100%;
  max-height: 210px;
  border-radius: 12px;
  overflow: hidden;
  background: #000000;
  flex-shrink: 0;
}

.banner {
  margin-top: 10px;
  border-radius: 12px;
  padding: 10px 14px;
  text-align: center;
}

.banner.ok {
  background: #ecfdf5;
  border: 1.5px solid #10b981;
  color: #065f46;
}

.banner.fail {
  background: #fef2f2;
  border: 1.5px solid #ef4444;
  color: #991b1b;
}

.banner-main {
  font-size: 19px;
  font-weight: 800;
}

.banner-sub {
  font-size: 12px;
  margin-top: 3px;
}

.manual-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
}

.manual-input {
  flex: 1;
  border-radius: 10px;
  padding: 6px 10px;
}

.log-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
  color: #334155;
  margin: 10px 0 6px;
}

.log-list {
  flex: 1;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.log-item {
  background: #ffffff;
  border-radius: 10px;
  padding: 9px 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 8px;
  border-left: 4px solid #10b981;
}

.log-item.fail {
  border-left-color: #ef4444;
}

.log-code {
  font-size: 13px;
  font-weight: 600;
  color: #0f172a;
}

.log-msg {
  font-size: 12px;
  color: #64748b;
  margin-top: 2px;
}

.log-right {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.rack-pill {
  background: #ccfbf1;
  color: #0f766e;
  font-weight: 700;
  font-size: 12px;
  padding: 2px 8px;
  border-radius: 6px;
}

.empty-tip {
  text-align: center;
  font-size: 12px;
  color: #94a3b8;
  padding: 24px 12px;
}
</style>
