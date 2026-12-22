<template>
  <el-card shadow="never" class="consumable-card">
    <template #header>
      <div class="header-row">
        <span>洗涤耗材库存管理</span>
        <el-button v-if="canManage" type="primary" @click="openEdit()">+ 新增耗材</el-button>
      </div>
    </template>

    <el-table :data="list" border stripe>
      <el-table-column prop="name" label="耗材名称" min-width="150" />
      <el-table-column prop="spec" label="规格" width="120" />
      <el-table-column prop="unit" label="单位" width="75" />
      <el-table-column label="当前库存" width="120" align="right">
        <template #default="{ row }">
          <strong :class="row.isLowStock ? 'low-stock' : ''">{{ row.stock }} {{ row.unit }}</strong>
          <el-tag v-if="row.isLowStock" type="danger" size="small" class="ml-6">低库存</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="minStock" label="预警阈值" width="95" align="right" />
      <el-table-column label="参考单价" width="105" align="right">
        <template #default="{ row }">{{ formatMoney(row.unitPriceFen) }}</template>
      </el-table-column>
      <el-table-column label="操作" width="210">
        <template #default="{ row }">
          <el-button size="small" type="success" plain @click="openStockDialog(row as ConsumableVO, 'in')">
            入库
          </el-button>
          <el-button size="small" type="warning" plain @click="openStockDialog(row as ConsumableVO, 'out')">
            领用
          </el-button>
          <el-button v-if="canManage" size="small" @click="openEdit(row as ConsumableVO)">
            编辑
          </el-button>
        </template>
      </el-table-column>
    </el-table>

    <el-dialog v-model="editVisible" :title="editForm.id ? '编辑耗材' : '新增耗材'" width="440px">
      <el-form label-width="95px">
        <el-form-item label="名称" required>
          <el-input v-model="editForm.name" placeholder="如：干洗溶剂、去渍剂、防尘袋" />
        </el-form-item>
        <el-form-item label="单位">
          <el-input v-model="editForm.unit" placeholder="瓶 / 桶 / 卷" />
        </el-form-item>
        <el-form-item label="规格">
          <el-input v-model="editForm.spec" placeholder="如：20L/桶" />
        </el-form-item>
        <el-form-item label="预警阈值">
          <el-input-number v-model="editForm.minStock" :min="0" />
        </el-form-item>
        <el-form-item label="参考单价(元)">
          <el-input-number v-model="editForm.unitPriceYuan" :min="0" :precision="2" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editVisible = false">取消</el-button>
        <el-button type="primary" @click="saveItem">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="stockVisible"
      :title="stockForm.type === 'in' ? '耗材入库' : '耗材领用'"
      width="420px"
    >
      <el-form label-width="85px">
        <el-form-item label="数量" required>
          <el-input-number v-model="stockForm.quantity" :min="1" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="stockForm.remark" placeholder="可选" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="stockVisible = false">取消</el-button>
        <el-button type="primary" @click="submitStock">确认</el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { consumableApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { formatMoney, yuanToFen } from '@shared/money';
import { PERMISSIONS } from '@shared/permissions';
import type { ConsumableVO } from '@shared/report';

const authStore = useAuthStore();
const canManage = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));
const list = ref<ConsumableVO[]>([]);

const editVisible = ref(false);
const editForm = reactive({
  id: undefined as number | undefined,
  name: '',
  unit: '瓶',
  spec: '',
  minStock: 5,
  unitPriceYuan: 0
});

const stockVisible = ref(false);
const stockForm = reactive({
  consumableId: 0,
  type: 'in' as 'in' | 'out',
  quantity: 1,
  remark: ''
});

async function loadList(): Promise<void> {
  list.value = await consumableApi.list();
}

function openEdit(row?: ConsumableVO): void {
  editForm.id = row?.id;
  editForm.name = row?.name ?? '';
  editForm.unit = row?.unit ?? '瓶';
  editForm.spec = row?.spec ?? '';
  editForm.minStock = row?.minStock ?? 5;
  editForm.unitPriceYuan = row ? Number((row.unitPriceFen / 100).toFixed(2)) : 0;
  editVisible.value = true;
}

async function saveItem(): Promise<void> {
  const res = await consumableApi.save({
    id: editForm.id,
    name: editForm.name,
    unit: editForm.unit,
    spec: editForm.spec,
    minStock: editForm.minStock,
    unitPriceFen: yuanToFen(editForm.unitPriceYuan)
  });
  if (res) {
    ElMessage.success('耗材已保存');
    editVisible.value = false;
    await loadList();
  }
}

function openStockDialog(row: ConsumableVO, type: 'in' | 'out'): void {
  stockForm.consumableId = row.id;
  stockForm.type = type;
  stockForm.quantity = 1;
  stockForm.remark = '';
  stockVisible.value = true;
}

async function submitStock(): Promise<void> {
  const res = await consumableApi.changeStock({
    consumableId: stockForm.consumableId,
    type: stockForm.type,
    quantity: stockForm.quantity,
    remark: stockForm.remark
  });
  if (res) {
    ElMessage.success(stockForm.type === 'in' ? '入库成功' : '领用成功');
    stockVisible.value = false;
    await loadList();
  }
}

onMounted(() => {
  void loadList();
});
</script>

<style scoped>
.consumable-card {
  border-radius: 12px;
}
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-weight: 600;
}
.low-stock {
  color: #dc2626;
}
.ml-6 {
  margin-left: 6px;
}
</style>
