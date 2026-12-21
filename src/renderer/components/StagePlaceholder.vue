<template>
  <div class="placeholder-page">
    <el-card shadow="never" class="placeholder-card">
      <div class="placeholder-title">{{ title }}</div>
      <el-tag type="info" size="large" class="placeholder-tag">{{ stage }}</el-tag>
      <p class="placeholder-desc">{{ description }}</p>
    </el-card>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  title: string;
  stage: string;
  description: string;
}>();
</script>

<style scoped>
.placeholder-page {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: calc(100vh - 140px);
}

.placeholder-card {
  width: 520px;
  text-align: center;
  padding: 24px;
  border-radius: 14px;
}

.placeholder-title {
  font-size: 24px;
  font-weight: 700;
  color: var(--color-text);
}

.placeholder-tag {
  margin: 16px 0;
}

.placeholder-desc {
  color: var(--color-text-secondary);
  line-height: 1.7;
  margin: 0;
}
</style>
