<template>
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
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { settingApi } from '@renderer/api';
import type { SystemInfoVO } from '@shared/ipc';

const info = ref<SystemInfoVO | null>(null);

async function openDir(target: 'data' | 'logs' | 'backups' | 'photos'): Promise<void> {
  await settingApi.openPath(target);
}

onMounted(async () => {
  info.value = await settingApi.getSystemInfo();
});
</script>

<style scoped>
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
</style>
