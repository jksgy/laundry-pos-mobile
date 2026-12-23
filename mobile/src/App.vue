<template>
  <router-view />
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useAppStore } from '@/stores/app';

const router = useRouter();
const appStore = useAppStore();

onMounted(async () => {
  const target = await appStore.tryRestore();
  await router.replace(`/${target}`);
});
</script>
