<template>
  <div class="camera-box">
    <div class="photo-thumbs">
      <div v-for="(p, idx) in photoPreviews" :key="p.path" class="thumb-item">
        <img :src="p.dataUrl" alt="衣物照片" />
        <button type="button" class="remove-btn" @click="removePhoto(idx)">×</button>
      </div>
      <el-button
        v-if="modelValue.length < 6"
        type="primary"
        plain
        @click="openCamera"
      >
        拍照举证 ({{ modelValue.length }}/6)
      </el-button>
    </div>

    <el-dialog
      v-model="dialogOpen"
      title="摄像头拍照（每件最多 6 张）"
      width="680px"
      @close="stopStream"
    >
      <div v-if="cameraError" class="camera-error">
        <el-alert type="warning" :closable="false" show-icon :title="cameraError" />
      </div>
      <div v-else class="camera-stage">
        <div v-if="devices.length > 1" class="device-select">
          <el-select v-model="selectedDeviceId" @change="startStream">
            <el-option
              v-for="d in devices"
              :key="d.deviceId"
              :label="d.label || 'USB 摄像头'"
              :value="d.deviceId"
            />
          </el-select>
        </div>
        <video ref="videoRef" autoplay playsinline class="preview-video" />
      </div>

      <template #footer>
        <el-button @click="dialogOpen = false">关闭</el-button>
        <el-button
          type="primary"
          :disabled="Boolean(cameraError) || modelValue.length >= 6"
          :loading="capturing"
          @click="capturePhoto"
        >
          拍摄并保存
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { photoApi } from '@renderer/api';

const LAST_CAMERA_KEY = 'laundry_last_camera_device';

const props = defineProps<{
  modelValue: string[];
  tempKey: string;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', value: string[]): void;
}>();

const dialogOpen = ref(false);
const cameraError = ref('');
const devices = ref<MediaDeviceInfo[]>([]);
const selectedDeviceId = ref('');
const videoRef = ref<HTMLVideoElement | null>(null);
const capturing = ref(false);
const photoPreviews = ref<Array<{ path: string; dataUrl: string }>>([]);

let mediaStream: MediaStream | null = null;

watch(
  () => props.modelValue,
  async (paths) => {
    const existingMap = new Map(photoPreviews.value.map((p) => [p.path, p.dataUrl]));
    const next: Array<{ path: string; dataUrl: string }> = [];
    for (const rel of paths) {
      const cached = existingMap.get(rel);
      if (cached) {
        next.push({ path: rel, dataUrl: cached });
      } else {
        try {
          const res = await photoApi.readBase64(rel, { silent: true });
          next.push({ path: rel, dataUrl: res.dataUrl });
        } catch {
          // ignore
        }
      }
    }
    photoPreviews.value = next;
  },
  { immediate: true, deep: true }
);

function stopStream(): void {
  if (mediaStream) {
    mediaStream.getTracks().forEach((t) => t.stop());
    mediaStream = null;
  }
}

async function startStream(): Promise<void> {
  stopStream();
  cameraError.value = '';
  try {
    const constraints: MediaStreamConstraints = {
      video: selectedDeviceId.value ? { deviceId: { exact: selectedDeviceId.value } } : true
    };
    mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
    if (selectedDeviceId.value) {
      localStorage.setItem(LAST_CAMERA_KEY, selectedDeviceId.value);
    }
    if (videoRef.value) {
      videoRef.value.srcObject = mediaStream;
    }
  } catch {
    cameraError.value = '未检测到可用摄像头或权限被占用，不影响正常开单。';
  }
}

async function openCamera(): Promise<void> {
  dialogOpen.value = true;
  cameraError.value = '';
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    cameraError.value = '当前环境不支持调用摄像头，不影响正常开单。';
    return;
  }
  try {
    const list = await navigator.mediaDevices.enumerateDevices();
    devices.value = list.filter((d) => d.kind === 'videoinput');
    const saved = localStorage.getItem(LAST_CAMERA_KEY);
    if (saved && devices.value.some((d) => d.deviceId === saved)) {
      selectedDeviceId.value = saved;
    } else if (devices.value[0]) {
      selectedDeviceId.value = devices.value[0].deviceId;
    }
  } catch {
    // fallback to default camera
  }
  await startStream();
}

async function capturePhoto(): Promise<void> {
  if (!videoRef.value || props.modelValue.length >= 6) return;
  capturing.value = true;
  try {
    const video = videoRef.value;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(vw, vh));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    const seq = props.modelValue.length + 1;
    const saved = await photoApi.save(dataUrl, props.tempKey, seq);
    photoPreviews.value.push({ path: saved.relativePath, dataUrl });
    emit('update:modelValue', [...props.modelValue, saved.relativePath]);
    ElMessage.success(`已拍摄第 ${seq} 张照片`);
  } finally {
    capturing.value = false;
  }
}

function removePhoto(index: number): void {
  const next = props.modelValue.filter((_, idx) => idx !== index);
  emit('update:modelValue', next);
}

onUnmounted(() => {
  stopStream();
});
</script>

<style scoped>
.photo-thumbs {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: center;
}
.thumb-item {
  position: relative;
  width: 72px;
  height: 72px;
  border-radius: 8px;
  overflow: hidden;
  border: 1px solid #cbd5e1;
}
.thumb-item img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.remove-btn {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: none;
  background: rgba(220, 38, 38, 0.85);
  color: #fff;
  cursor: pointer;
  line-height: 20px;
}
.preview-video {
  width: 100%;
  max-height: 380px;
  background: #0f172a;
  border-radius: 10px;
}
.device-select {
  margin-bottom: 10px;
}
</style>
