<template>
  <el-card shadow="never" class="tab-card">
    <template #header>
      <div class="header-row">
        <span class="card-title">价格与服务配置</span>
        <div class="btn-group">
          <el-button @click="handleExportExcel">导出 Excel 价格表</el-button>
          <el-button v-if="canEdit" type="primary" plain @click="handlePreviewImport">
            导入 Excel 价格表
          </el-button>
        </div>
      </div>
    </template>

    <el-tabs v-model="subTab">
      <el-tab-pane label="价格矩阵" name="matrix">
        <div class="filter-bar">
          <el-select v-model="selectedGroupId" placeholder="全部分组" clearable style="width: 180px">
            <el-option v-for="g in catalog?.groups ?? []" :key="g.id" :label="g.name" :value="g.id" />
          </el-select>
          <el-input
            v-model="keyword"
            placeholder="搜索品类名称或拼音首字母（如 cs、yrf）"
            clearable
            style="width: 300px"
          />
          <el-button v-if="canEdit" type="primary" @click="openNewCategory">新增品类</el-button>
          <el-button
            v-if="canEdit"
            type="success"
            :disabled="dirtyCells.size === 0"
            :loading="savingPrices"
            @click="handleSavePrices"
          >
            保存价格修改 ({{ dirtyCells.size }})
          </el-button>
        </div>

        <el-table :data="filteredCategories" border stripe max-height="500">
          <el-table-column prop="name" label="品类" width="160" fixed />
          <el-table-column prop="pinyin" label="拼音" width="90" />
          <el-table-column label="常用" width="70">
            <template #default="scope">
              <el-tag v-if="scope.row.isCommon" type="success" size="small">常用</el-tag>
            </template>
          </el-table-column>
          <el-table-column
            v-for="srv in catalog?.serviceTypes ?? []"
            :key="srv.id"
            :label="`${srv.name}(元)`"
            min-width="115"
          >
            <template #default="scope">
              <el-input
                :model-value="getCellInput(scope.row.id, srv.id)"
                :disabled="!canEdit"
                placeholder="-"
                size="small"
                @update:model-value="onCellChange(scope.row.id, srv.id, $event)"
              />
            </template>
          </el-table-column>
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="服务类型" name="services">
        <el-table :data="catalog?.serviceTypes ?? []" border stripe>
          <el-table-column prop="name" label="服务名称" width="160" />
          <el-table-column prop="defaultDays" label="默认取衣天数" width="140" />
          <el-table-column label="参与会员折扣" width="140">
            <template #default="scope">{{ scope.row.allowDiscount ? '是' : '否' }}</template>
          </el-table-column>
          <el-table-column prop="sort" label="排序" width="100" />
        </el-table>
      </el-tab-pane>

      <el-tab-pane label="附加服务" name="addons">
        <el-table :data="catalog?.addons ?? []" border stripe>
          <el-table-column prop="name" label="名称" width="160" />
          <el-table-column label="计费方式" width="140">
            <template #default="scope">
              {{ scope.row.priceType === 'percent' ? '按百分比加收' : '固定金额' }}
            </template>
          </el-table-column>
          <el-table-column label="收费标准" width="160">
            <template #default="scope">
              {{
                scope.row.priceType === 'percent'
                  ? `+${scope.row.value / 10}%`
                  : formatMoney(scope.row.value)
              }}
            </template>
          </el-table-column>
          <el-table-column label="是否加急" width="120">
            <template #default="scope">{{ scope.row.isUrgent ? '是' : '否' }}</template>
          </el-table-column>
        </el-table>
      </el-tab-pane>
    </el-tabs>

    <!-- 新增品类弹窗 -->
    <el-dialog v-model="catDialogVisible" title="新增衣物品类" width="460px">
      <el-form :model="catForm" label-width="95px" size="large">
        <el-form-item label="所属分组">
          <el-select v-model="catForm.groupId" style="width: 100%">
            <el-option v-for="g in catalog?.groups ?? []" :key="g.id" :label="g.name" :value="g.id" />
          </el-select>
        </el-form-item>
        <el-form-item label="品类名称">
          <el-input v-model="catForm.name" placeholder="例如：真丝衬衫" />
        </el-form-item>
        <el-form-item label="拼音首字母">
          <el-input v-model="catForm.pinyin" placeholder="留空则自动生成" />
        </el-form-item>
        <el-form-item label="常用置顶">
          <el-switch v-model="catForm.isCommon" />
        </el-form-item>
        <el-form-item label="参与折扣">
          <el-switch v-model="catForm.allowDiscount" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="catDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="handleSaveCategory">保存</el-button>
      </template>
    </el-dialog>

    <!-- 导入预览弹窗 -->
    <el-dialog v-model="importDialogVisible" title="Excel 价格表导入预览" width="680px">
      <div v-if="importPreview">
        <el-alert
          type="info"
          :closable="false"
          show-icon
          class="mb-12"
          :title="`识别结果：新增 ${importPreview.insertCount} 项，修改 ${importPreview.updateCount} 项，无变化 ${importPreview.unchangedCount} 项，错误 ${importPreview.errorCount} 行`"
        />
        <el-table
          v-if="importPreview.errors.length > 0"
          :data="importPreview.errors"
          border
          max-height="160"
          class="mb-12"
        >
          <el-table-column prop="rowNumber" label="错误行号" width="100" />
          <el-table-column prop="reason" label="失败原因" />
        </el-table>
        <el-table
          :data="importPreview.rows.filter((r) => r.action !== 'unchanged')"
          border
          max-height="260"
        >
          <el-table-column prop="categoryName" label="品类" width="150" />
          <el-table-column prop="serviceName" label="服务" width="90" />
          <el-table-column label="变更类型" width="90">
            <template #default="scope">
              <el-tag :type="scope.row.action === 'insert' ? 'success' : 'warning'" size="small">
                {{ scope.row.action === 'insert' ? '新增' : '修改' }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="新价格" width="110">
            <template #default="scope">{{ formatMoney(scope.row.priceFen) }}</template>
          </el-table-column>
        </el-table>
      </div>
      <template #footer>
        <el-button @click="importDialogVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!importPreview || importPreview.insertCount + importPreview.updateCount === 0"
          @click="handleConfirmImport"
        >
          确认写入
        </el-button>
      </template>
    </el-dialog>
  </el-card>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { catalogApi } from '@renderer/api';
import { useAuthStore } from '@renderer/stores/auth';
import { PERMISSIONS } from '@shared/permissions';
import { fenToYuan, formatMoney, yuanToFen } from '@shared/money';
import type { FullCatalogVO, PriceCellDTO, PriceImportPreviewVO } from '@shared/catalog';

const authStore = useAuthStore();
const canEdit = computed(() => authStore.can(PERMISSIONS.SETTING_MANAGE));

const subTab = ref('matrix');
const catalog = ref<FullCatalogVO | null>(null);
const selectedGroupId = ref<number | undefined>(undefined);
const keyword = ref('');
const cellInputs = reactive<Record<string, string>>({});
const dirtyCells = ref<Set<string>>(new Set());
const savingPrices = ref(false);

const catDialogVisible = ref(false);
const catForm = reactive({
  groupId: 1,
  name: '',
  pinyin: '',
  isCommon: false,
  allowDiscount: true
});

const importDialogVisible = ref(false);
const importPreview = ref<PriceImportPreviewVO | null>(null);

const filteredCategories = computed(() => {
  if (!catalog.value) return [];
  const kw = keyword.value.trim().toLowerCase();
  return catalog.value.categories.filter((c) => {
    if (selectedGroupId.value && c.groupId !== selectedGroupId.value) return false;
    if (kw && !c.name.toLowerCase().includes(kw) && !c.pinyin.toLowerCase().includes(kw)) {
      return false;
    }
    return true;
  });
});

function cellKey(catId: number, srvId: number): string {
  return `${catId}_${srvId}`;
}

function getCellInput(catId: number, srvId: number): string {
  return cellInputs[cellKey(catId, srvId)] ?? '';
}

function onCellChange(catId: number, srvId: number, val: string): void {
  const key = cellKey(catId, srvId);
  cellInputs[key] = val;
  dirtyCells.value.add(key);
}

async function loadCatalog(): Promise<void> {
  const data = await catalogApi.getFull(false);
  catalog.value = data;
  dirtyCells.value.clear();
  for (const key of Object.keys(cellInputs)) {
    delete cellInputs[key];
  }
  for (const p of data.prices) {
    cellInputs[cellKey(p.categoryId, p.serviceTypeId)] = fenToYuan(p.price);
  }
}

async function handleSavePrices(): Promise<void> {
  if (!catalog.value || dirtyCells.value.size === 0) return;
  const existingMap = new Map(
    catalog.value.prices.map((p) => [cellKey(p.categoryId, p.serviceTypeId), p])
  );
  const payload: PriceCellDTO[] = [];

  for (const key of dirtyCells.value) {
    const [catIdStr, srvIdStr] = key.split('_');
    const categoryId = Number(catIdStr);
    const serviceTypeId = Number(srvIdStr);
    const raw = (cellInputs[key] ?? '').trim();
    const existing = existingMap.get(key);

    if (raw === '') {
      payload.push({
        categoryId,
        serviceTypeId,
        priceMode: existing?.priceMode ?? 'piece',
        price: null
      });
    } else {
      let fen: number;
      try {
        fen = yuanToFen(raw);
        if (fen < 0) throw new Error('neg');
      } catch {
        ElMessage.error(`价格格式无效："${raw}"`);
        return;
      }
      payload.push({
        categoryId,
        serviceTypeId,
        priceMode: existing?.priceMode ?? 'piece',
        price: fen,
        memberPrice: existing?.memberPrice ?? null
      });
    }
  }

  savingPrices.value = true;
  try {
    await catalogApi.batchSavePrices(payload);
    ElMessage.success(`已保存 ${payload.length} 项价格变更`);
    await loadCatalog();
  } finally {
    savingPrices.value = false;
  }
}

function openNewCategory(): void {
  catForm.groupId = catalog.value?.groups[0]?.id ?? 1;
  catForm.name = '';
  catForm.pinyin = '';
  catForm.isCommon = false;
  catForm.allowDiscount = true;
  catDialogVisible.value = true;
}

async function handleSaveCategory(): Promise<void> {
  if (!catForm.name.trim()) {
    ElMessage.warning('请输入品类名称');
    return;
  }
  await catalogApi.saveCategory({ ...catForm });
  ElMessage.success('已新增品类');
  catDialogVisible.value = false;
  await loadCatalog();
}

async function handleExportExcel(): Promise<void> {
  const res = await catalogApi.exportPricesExcel();
  if (res) {
    ElMessage.success(`价格表已导出至：${res.filePath}`);
  }
}

async function handlePreviewImport(): Promise<void> {
  const preview = await catalogApi.previewPricesExcel();
  if (!preview) return;
  importPreview.value = preview;
  importDialogVisible.value = true;
}

async function handleConfirmImport(): Promise<void> {
  if (!importPreview.value) return;
  const res = await catalogApi.confirmImportPrices(importPreview.value.rows);
  ElMessage.success(`导入完成：新增 ${res.inserted} 项，修改 ${res.updated} 项`);
  importDialogVisible.value = false;
  await loadCatalog();
}

onMounted(() => {
  void loadCatalog();
});
</script>

<style scoped>
.tab-card {
  border-radius: 12px;
}
.header-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
}
.btn-group {
  display: flex;
  gap: 10px;
}
.filter-bar {
  display: flex;
  gap: 12px;
  align-items: center;
  margin-bottom: 14px;
  flex-wrap: wrap;
}
.mb-12 {
  margin-bottom: 12px;
}
</style>
