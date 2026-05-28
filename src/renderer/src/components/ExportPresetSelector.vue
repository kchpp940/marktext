<template>
  <div class="export-preset-selector">
    <div class="eps-label">Export Preset:</div>
    <select
      v-model="selectedPresetId"
      class="eps-select"
      @change="onPresetChange"
    >
      <option value="">-- Select Preset --</option>
      <option
        v-for="preset in presetsForType"
        :key="preset.id"
        :value="preset.id"
      >
        {{ preset.name }}{{ preset.isDefault ? ' (Default)' : '' }}
      </option>
    </select>

    <button
      v-if="selectedPreset"
      class="eps-btn eps-btn-secondary"
      title="Manage Presets"
      @click="openSettings"
    >
      ⚙ Manage
    </button>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { ipcRenderer } from 'electron'
import type { ExportPreset } from 'common/exportPreset/types'
import { exportPresetService } from '../services/exportPresetService'

const props = defineProps<{
  exportType: 'pdf' | 'html'
}>()

const emit = defineEmits<{
  (e: 'preset-selected', preset: ExportPreset | null): void
}>()

const presets = ref<ExportPreset[]>([])
const selectedPresetId = ref<string>('')

const presetsForType = computed(() => {
  return presets.value.filter(p => p.exportType === props.exportType)
})

const selectedPreset = computed(() => {
  if (!selectedPresetId.value) return null
  return presets.value.find(p => p.id === selectedPresetId.value) || null
})

const onPresetChange = () => {
  emit('preset-selected', selectedPreset.value)
}

const loadPresets = async () => {
  try {
    presets.value = await exportPresetService.getAll()
    const active = await exportPresetService.getActivePresetForType(props.exportType)
    if (active) {
      selectedPresetId.value = active.id
      emit('preset-selected', active)
    } else if (presetsForType.value.length > 0) {
      const defaultPreset = presetsForType.value.find(p => p.isDefault) || presetsForType.value[0]
      selectedPresetId.value = defaultPreset.id
      emit('preset-selected', defaultPreset)
    }
  } catch (err) {
    console.error('Failed to load presets:', err)
  }
}

const openSettings = () => {
  ipcRenderer.send('app-create-settings-window', 'export-presets')
}

const unsubscribe = exportPresetService.onChange(() => {
  loadPresets()
})

watch(() => props.exportType, () => {
  selectedPresetId.value = ''
  loadPresets()
})

onMounted(() => {
  loadPresets()
})

onUnmounted(() => {
  unsubscribe()
})
</script>

<style scoped>
.export-preset-selector {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
}

.eps-label {
  font-size: 13px;
  font-weight: 500;
  color: var(--eps-text, #555);
  white-space: nowrap;
}

.eps-select {
  flex: 1;
  padding: 6px 10px;
  border: 1px solid var(--eps-border, #ddd);
  border-radius: 6px;
  font-size: 13px;
  background: var(--eps-bg, #fff);
  color: var(--eps-text, #333);
  max-width: 280px;
}

.eps-btn {
  padding: 6px 12px;
  border: 1px solid var(--eps-border, #ddd);
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  transition: all 0.15s ease;
}

.eps-btn-secondary {
  background: var(--eps-bg, #fff);
  color: var(--eps-text, #333);
}

.eps-btn-secondary:hover {
  background: var(--eps-bg-hover, #f5f5f5);
}

.dark .eps-label {
  color: var(--eps-text-dark, #ccc);
}

.dark .eps-select {
  background: var(--eps-bg-dark, #2d2d2d);
  border-color: var(--eps-border-dark, #444);
  color: var(--eps-text-dark, #e0e0e0);
}

.dark .eps-btn {
  background: var(--eps-bg-dark, #2d2d2d);
  border-color: var(--eps-border-dark, #444);
  color: var(--eps-text-dark, #e0e0e0);
}
</style>
