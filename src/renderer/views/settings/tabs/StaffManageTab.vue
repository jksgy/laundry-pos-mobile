<template>
  <el-card shadow="never" class="tab-card">
    <template #header>
      <div class="header-row">
        <span class="card-title">员工与权限管理</span>
        <el-button type="primary" @click="openCreateDialog">新增员工</el-button>
      </div>
    </template>

    <el-table :data="staffList" stripe border>
      <el-table-column prop="name" label="姓名" width="140" />
      <el-table-column label="角色" width="110">
        <template #default="{ row }">
          <el-tag :type="row.role === 'manager' ? 'danger' : 'primary'">
            {{ row.role === 'manager' ? '店长' : '店员' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column label="状态" width="100">
        <template #default="{ row }">
          <el-tag :type="row.status === 'active' ? 'success' : 'info'">
            {{ row.status === 'active' ? '在职' : '已停用' }}
          </el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="createdAt" label="创建时间" width="185" />
      <el-table-column label="操作" min-width="280">
        <template #default="scope">
          <el-button size="small" @click="openEditDialog(scope.row as StaffVO)">编辑</el-button>
          <el-button size="small" type="warning" plain @click="openResetPin(scope.row as StaffVO)">
            重置 PIN
          </el-button>
          <el-button
            size="small"
            :type="scope.row.status === 'active' ? 'danger' : 'success'"
            plain
            @click="handleToggleStatus(scope.row as StaffVO)"
          >
            {{ scope.row.status === 'active' ? '停用' : '启用' }}
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑员工' : '新增员工'"
      width="560px"
      :close-on-click-modal="false"
    >
      <el-form :model="form" label-width="100px" size="large">
        <el-form-item label="员工姓名">
          <el-input v-model="form.name" placeholder="请输入员工姓名" />
        </el-form-item>
        <el-form-item label="角色">
          <el-radio-group v-model="form.role">
            <el-radio value="clerk">店员</el-radio>
            <el-radio value="manager">店长（全部权限）</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="!editingId" label="登录 PIN">
          <el-input
            v-model="form.pin"
            type="password"
            maxlength="6"
            show-password
            placeholder="4~6 位纯数字"
          />
        </el-form-item>
        <el-form-item v-if="form.role === 'clerk'" label="细粒度权限">
          <el-checkbox-group v-model="form.permissions" class="perm-grid">
            <el-checkbox v-for="perm in ALL_PERMISSIONS" :key="perm" :value="perm">
              {{ PERMISSION_LABELS[perm] }}
            </el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="handleSubmit">保存</el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { staffApi } from '@renderer/api';
import type { StaffVO } from '@shared/ipc';
import {
  ALL_PERMISSIONS,
  PERMISSION_LABELS,
  ROLE_DEFAULT_PERMISSIONS,
  type Permission,
  type StaffRole
} from '@shared/permissions';

const staffList = ref<StaffVO[]>([]);
const dialogVisible = ref(false);
const editingId = ref<number | null>(null);
const saving = ref(false);

const form = reactive<{
  name: string;
  role: StaffRole;
  pin: string;
  permissions: Permission[];
}>({
  name: '',
  role: 'clerk',
  pin: '',
  permissions: [...ROLE_DEFAULT_PERMISSIONS.clerk]
});

async function loadStaff(): Promise<void> {
  staffList.value = await staffApi.list(true);
}

function openCreateDialog(): void {
  editingId.value = null;
  form.name = '';
  form.role = 'clerk';
  form.pin = '';
  form.permissions = [...ROLE_DEFAULT_PERMISSIONS.clerk];
  dialogVisible.value = true;
}

function openEditDialog(row: StaffVO): void {
  editingId.value = row.id;
  form.name = row.name;
  form.role = row.role;
  form.pin = '';
  form.permissions = [...row.permissions];
  dialogVisible.value = true;
}

async function handleSubmit(): Promise<void> {
  if (!form.name.trim()) {
    ElMessage.warning('请输入员工姓名');
    return;
  }
  saving.value = true;
  try {
    if (editingId.value) {
      await staffApi.update({
        id: editingId.value,
        name: form.name.trim(),
        role: form.role,
        permissions: form.role === 'manager' ? [] : [...form.permissions]
      });
      ElMessage.success('员工信息已更新');
    } else {
      if (!/^\d{4,6}$/.test(form.pin)) {
        ElMessage.warning('PIN 码必须为 4~6 位纯数字');
        return;
      }
      await staffApi.create({
        name: form.name.trim(),
        pin: form.pin,
        role: form.role,
        permissions: form.role === 'manager' ? [] : [...form.permissions]
      });
      ElMessage.success('已新增员工');
    }
    dialogVisible.value = false;
    await loadStaff();
  } finally {
    saving.value = false;
  }
}

async function openResetPin(row: StaffVO): Promise<void> {
  const result = await ElMessageBox.prompt(`请输入【${row.name}】的新 PIN 码（4~6 位数字）`, '重置 PIN', {
    confirmButtonText: '确认重置',
    cancelButtonText: '取消',
    inputPattern: /^\d{4,6}$/,
    inputErrorMessage: 'PIN 码必须为 4~6 位纯数字',
    inputType: 'password'
  }).catch(() => null);
  if (!result) return;

  await staffApi.resetPin({ staffId: row.id, newPin: result.value });
  ElMessage.success('PIN 码已重置');
}

async function handleToggleStatus(row: StaffVO): Promise<void> {
  const targetStatus = row.status === 'active' ? 'disabled' : 'active';
  const actionText = targetStatus === 'disabled' ? '停用' : '启用';
  const ok = await ElMessageBox.confirm(
    `确定要${actionText}员工【${row.name}】吗？停用后不会删除历史业务记录。`,
    `${actionText}员工`,
    {
      confirmButtonText: `确认${actionText}`,
      cancelButtonText: '取消',
      type: 'warning'
    }
  ).catch(() => false);
  if (!ok) return;

  await staffApi.toggleStatus({ staffId: row.id, status: targetStatus });
  ElMessage.success(`已${actionText}员工`);
  await loadStaff();
}

onMounted(() => {
  void loadStaff();
});
</script>

<style scoped>
.tab-card {
  border-radius: 12px;
}
.header-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
}
.perm-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px 16px;
}
</style>
