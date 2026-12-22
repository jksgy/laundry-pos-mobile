<template>
  <div class="about-wrap">
    <el-card shadow="never" class="tab-card">
      <template #header>
        <div class="card-title">关于本系统</div>
      </template>

      <el-descriptions v-if="info" :column="1" border size="large">
        <el-descriptions-item label="软件版本">v{{ info.version }}</el-descriptions-item>
        <el-descriptions-item label="数据库文件">
          <div class="path-row">
            <span class="mono">{{ info.dbPath }}</span>
            <el-button size="small" @click="openDir('data')">打开目录</el-button>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="本地备份目录">
          <div class="path-row">
            <span class="mono">{{ info.backupDir }}</span>
            <el-button size="small" @click="openDir('backups')">打开目录</el-button>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="运行日志目录">
          <div class="path-row">
            <span class="mono">{{ info.logDir }}</span>
            <el-button size="small" @click="openDir('logs')">打开目录</el-button>
          </div>
        </el-descriptions-item>
        <el-descriptions-item label="衣物照片目录">
          <div class="path-row">
            <span class="mono">{{ info.photoDir }}</span>
            <el-button size="small" @click="openDir('photos')">打开目录</el-button>
          </div>
        </el-descriptions-item>
      </el-descriptions>
    </el-card>

    <!-- 演示与性能压测数据生成器（开发模式默认显示，打包版店长可手动勾选启用以便验收） -->
    <el-card v-if="canManage" shadow="never" class="tab-card">
      <template #header>
        <div class="path-row">
          <span class="card-title">演示与性能压测数据工具（仅用于测试验收）</span>
          <el-checkbox v-if="!isDev" v-model="showDemoTools">解锁测试工具</el-checkbox>
        </div>
      </template>

      <div v-if="isDev || showDemoTools" class="demo-actions">
        <el-alert
          type="warning"
          :closable="false"
          class="mb-12"
          title="注意：生成的数据会直接写入当前本地数据库，请在测试环境或备份后再执行。"
        />
        <div class="btn-row">
          <el-button type="primary" :loading="generating" @click="runGenerate('demo')">
            生成 3 个月演示数据（500 会员 + 8,000 订单）
          </el-button>
          <el-button type="danger" plain :loading="generating" @click="runGenerate('perf')">
            生成性能压测数据（50,000 会员 + 100,000 订单）
          </el-button>
        </div>
      </div>
      <div v-else class="hint-text">
        生产模式下默认隐藏，勾选右上角「解锁测试工具」即可在验收时生成演示或压测数据。
      </div>
    </el-card>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { demoApi, settingApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { PERMISSIONS } from '@shared/permissions';
import type { SystemInfoVO } from '@shared/ipc';

const authStore = useAuthStore();
const canManage = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));
const isDev = import.meta.env.DEV;
const showDemoTools = ref(false);
const generating = ref(false);
const info = ref<SystemInfoVO | null>(null);

async function openDir(target: 'data' | 'logs' | 'backups' | 'photos'): Promise<void> {
  await settingApi.openPath(target);
}

async function runGenerate(mode: 'demo' | 'perf'): Promise<void> {
  const label = mode === 'demo' ? '500 会员 + 8,000 订单' : '50,000 会员 + 100,000 订单';
  const confirmed = await ElMessageBox.confirm(
    `确定要向当前数据库写入【${label}】吗？`,
    '确认生成测试数据',
    { type: 'warning', confirmButtonText: '确认生成', cancelButtonText: '取消' }
  ).catch(() => false);
  if (!confirmed) return;

  generating.value = true;
  try {
    const res = await demoApi.generate(mode);
    if (res) {
      ElMessage.success(
        `生成完成：新增 ${res.membersCreated} 会员、${res.ordersCreated} 订单，耗时 ${(res.elapsedMs / 1000).toFixed(2)} 秒`
      );
    }
  } finally {
    generating.value = false;
  }
}

onMounted(async () => {
  info.value = await settingApi.getSystemInfo();
});
</script>

<style scoped>
.about-wrap {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.tab-card {
  border-radius: 12px;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
}
.path-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.mono {
  font-family: Consolas, monospace;
  font-size: 14px;
  word-break: break-all;
}
.btn-row {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.mb-12 {
  margin-bottom: 12px;
}
.hint-text {
  color: #64748b;
  font-size: 14px;
}
</style>
