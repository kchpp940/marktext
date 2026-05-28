<template>
  <div class="export-preset-manager">
    <div class="epm-header">
      <h3>Export Presets</h3>
      <div class="epm-actions">
        <select v-model="selectedType" class="epm-type-select">
          <option value="pdf">PDF Presets</option>
          <option value="html">HTML Presets</option>
        </select>
        <button class="epm-btn epm-btn-primary" @click="createNewPreset">+ New Preset</button>
        <button class="epm-btn epm-btn-secondary" @click="resetToDefaults">Reset Defaults</button>
      </div>
    </div>

    <div class="epm-list" v-if="filteredPresets.length > 0">
      <div
        v-for="preset in filteredPresets"
        :key="preset.id"
        class="epm-preset-card"
        :class="{ 'is-active': activePresetId === preset.id }"
        @click="selectPreset(preset)"
      >
        <div class="epm-preset-header">
          <div class="epm-preset-title">
            <span class="epm-preset-name">{{ preset.name }}</span>
            <span v-if="preset.isDefault" class="epm-badge">Default</span>
            <span v-if="activePresetId === preset.id" class="epm-badge epm-badge-active">Active</span>
          </div>
          <div class="epm-preset-actions" @click.stop>
            <button class="epm-btn-icon" title="Set Active" @click="setActive(preset.id)">✓</button>
            <button class="epm-btn-icon" title="Duplicate" @click="duplicatePreset(preset.id)">⧉</button>
            <button
              v-if="!preset.isDefault"
              class="epm-btn-icon epm-btn-danger"
              title="Delete"
              @click="deletePreset(preset.id)"
            >✕</button>
          </div>
        </div>
        <div class="epm-preset-summary">
          <span>Theme: {{ preset.theme }}</span>
          <span>Highlight: {{ preset.codeHighlightStyle }}</span>
          <span>Embed images: {{ preset.embedImages ? 'Yes' : 'No' }}</span>
          <span>Mermaid: {{ preset.renderMermaid ? 'On' : 'Off' }}</span>
          <span>KaTeX: {{ preset.renderKatex ? 'On' : 'Off' }}</span>
        </div>
      </div>
    </div>

    <div class="epm-empty" v-else>
      <p>No presets found. Create a new one to get started.</p>
    </div>

    <div class="epm-editor" v-if="editingPreset">
      <div class="epm-editor-header">
        <h4>{{ isNewPreset ? 'Create Preset' : 'Edit Preset' }}</h4>
        <div class="epm-editor-actions">
          <button class="epm-btn epm-btn-primary" @click="savePreset">Save</button>
          <button class="epm-btn epm-btn-secondary" @click="cancelEdit">Cancel</button>
        </div>
      </div>

      <div class="epm-editor-body">
        <div class="epm-field">
          <label>Preset Name</label>
          <input v-model="editingPreset.name" type="text" placeholder="My Export Preset" />
        </div>

        <div class="epm-field">
          <label>Export Type</label>
          <select v-model="editingPreset.exportType" :disabled="!isNewPreset">
            <option value="pdf">PDF</option>
            <option value="html">HTML</option>
          </select>
        </div>

        <div class="epm-field">
          <label>Theme</label>
          <select v-model="editingPreset.theme">
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </div>

        <div class="epm-field">
          <label>Code Highlight Style</label>
          <select v-model="editingPreset.codeHighlightStyle">
            <option v-for="style in highlightStyles" :key="style" :value="style">{{ style }}</option>
          </select>
        </div>

        <div class="epm-field">
          <label class="epm-checkbox-label">
            <input v-model="editingPreset.embedImages" type="checkbox" />
            Embed Images (Base64)
          </label>
        </div>

        <div class="epm-section-title">Diagram & Math Rendering</div>

        <div class="epm-field">
          <label class="epm-checkbox-label">
            <input v-model="editingPreset.renderMermaid" type="checkbox" />
            Render Mermaid Diagrams
          </label>
        </div>

        <div class="epm-field" v-if="editingPreset.renderMermaid">
          <label>Mermaid Theme</label>
          <select v-model="editingPreset.mermaidTheme">
            <option value="default">Default</option>
            <option value="dark">Dark</option>
            <option value="forest">Forest</option>
            <option value="neutral">Neutral</option>
          </select>
        </div>

        <div class="epm-field">
          <label class="epm-checkbox-label">
            <input v-model="editingPreset.renderKatex" type="checkbox" />
            Render KaTeX Math
          </label>
        </div>

        <div class="epm-section-title">Page Layout</div>

        <div class="epm-field-row">
          <div class="epm-field epm-field-small">
            <label>Margin Top (mm)</label>
            <input v-model.number="editingPreset.pageMargin.top" type="number" min="0" max="100" />
          </div>
          <div class="epm-field epm-field-small">
            <label>Margin Right (mm)</label>
            <input v-model.number="editingPreset.pageMargin.right" type="number" min="0" max="100" />
          </div>
          <div class="epm-field epm-field-small">
            <label>Margin Bottom (mm)</label>
            <input v-model.number="editingPreset.pageMargin.bottom" type="number" min="0" max="100" />
          </div>
          <div class="epm-field epm-field-small">
            <label>Margin Left (mm)</label>
            <input v-model.number="editingPreset.pageMargin.left" type="number" min="0" max="100" />
          </div>
        </div>

        <div class="epm-section-title">Header & Footer</div>

        <div class="epm-field">
          <label class="epm-checkbox-label">
            <input v-model="editingPreset.headerFooterEnabled" type="checkbox" />
            Enable Header & Footer
          </label>
        </div>

        <template v-if="editingPreset.headerFooterEnabled">
          <div class="epm-field">
            <label>Header Text</label>
            <input v-model="editingPreset.headerText" type="text" placeholder="Header text" />
          </div>
          <div class="epm-field">
            <label>Footer Text</label>
            <input v-model="editingPreset.footerText" type="text" placeholder="Footer text" />
          </div>
          <div class="epm-field">
            <label class="epm-checkbox-label">
              <input v-model="editingPreset.headerFooterStyled" type="checkbox" />
              Styled Header/Footer
            </label>
          </div>
        </template>

        <div class="epm-section-title">File Naming</div>

        <div class="epm-field">
          <label>File Name Pattern</label>
          <input v-model="editingPreset.fileNamePattern" type="text" placeholder="{filename}" />
          <span class="epm-help-text">
            Available variables: {filename}, {date}, {datetime}
          </span>
        </div>

        <div class="epm-section-title">Advanced</div>

        <div class="epm-field">
          <label class="epm-checkbox-label">
            <input v-model="editingPreset.printOptimization" type="checkbox" />
            Print Optimization
          </label>
        </div>

        <div class="epm-field">
          <label>Extra CSS</label>
          <textarea
            v-model="editingPreset.extraCss"
            placeholder="Custom CSS for export..."
            rows="4"
            class="epm-textarea"
          ></textarea>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import type { ExportPreset } from 'common/exportPreset/types'
import { DEFAULT_CODE_HIGHLIGHT_STYLES, createDefaultPreset } from 'common/exportPreset/types'
import { exportPresetService } from '../services/exportPresetService'

const highlightStyles = DEFAULT_CODE_HIGHLIGHT_STYLES

const presets = ref<ExportPreset[]>([])
const activePresetId = ref<string | null>(null)
const selectedType = ref<'pdf' | 'html'>('pdf')
const editingPreset = ref<ExportPreset | null>(null)
const isNewPreset = ref(false)

const filteredPresets = computed(() => {
  return presets.value.filter(p => p.exportType === selectedType.value)
})

const loadPresets = async () => {
  try {
    presets.value = await exportPresetService.getAll()
  } catch (err) {
    console.error('Failed to load presets:', err)
  }
}

const selectPreset = (preset: ExportPreset) => {
  editingPreset.value = { ...preset, pageMargin: { ...preset.pageMargin } }
  isNewPreset.value = false
}

const createNewPreset = () => {
  const newPreset = createDefaultPreset(selectedType.value)
  newPreset.name = `New ${selectedType.value.toUpperCase()} Preset`
  newPreset.isDefault = false
  editingPreset.value = newPreset
  isNewPreset.value = true
}

const savePreset = async () => {
  if (!editingPreset.value) return

  try {
    if (isNewPreset.value) {
      await exportPresetService.add(editingPreset.value)
    } else {
      await exportPresetService.update(editingPreset.value.id, editingPreset.value)
    }
    editingPreset.value = null
    isNewPreset.value = false
    await loadPresets()
  } catch (err) {
    console.error('Failed to save preset:', err)
  }
}

const cancelEdit = () => {
  editingPreset.value = null
  isNewPreset.value = false
}

const setActive = async (id: string) => {
  try {
    await exportPresetService.setActive(id)
    activePresetId.value = id
  } catch (err) {
    console.error('Failed to set active preset:', err)
  }
}

const duplicatePreset = async (id: string) => {
  try {
    await exportPresetService.duplicate(id)
    await loadPresets()
  } catch (err) {
    console.error('Failed to duplicate preset:', err)
  }
}

const deletePreset = async (id: string) => {
  try {
    await exportPresetService.delete(id)
    if (editingPreset.value?.id === id) {
      editingPreset.value = null
    }
    await loadPresets()
  } catch (err) {
    console.error('Failed to delete preset:', err)
  }
}

const resetToDefaults = async () => {
  try {
    await exportPresetService.resetToDefaults()
    editingPreset.value = null
    isNewPreset.value = false
    await loadPresets()
  } catch (err) {
    console.error('Failed to reset presets:', err)
  }
}

const unsubscribe = exportPresetService.onChange((state) => {
  presets.value = state.presets
  activePresetId.value = state.activePresetId
})

onMounted(() => {
  loadPresets()
})

onUnmounted(() => {
  unsubscribe()
})
</script>

<style scoped>
.export-preset-manager {
  padding: 16px;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  color: var(--epm-text, #333);
}

.epm-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.epm-header h3 {
  margin: 0;
  font-size: 18px;
}

.epm-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.epm-type-select {
  padding: 6px 10px;
  border: 1px solid var(--epm-border, #ddd);
  border-radius: 6px;
  background: var(--epm-bg, #fff);
  color: var(--epm-text, #333);
  font-size: 13px;
}

.epm-btn {
  padding: 6px 14px;
  border: 1px solid var(--epm-border, #ddd);
  border-radius: 6px;
  cursor: pointer;
  font-size: 13px;
  transition: all 0.15s ease;
}

.epm-btn-primary {
  background: #4a90d9;
  color: #fff;
  border-color: #4a90d9;
}

.epm-btn-primary:hover {
  background: #357abd;
}

.epm-btn-secondary {
  background: var(--epm-bg, #fff);
  color: var(--epm-text, #333);
}

.epm-btn-secondary:hover {
  background: var(--epm-bg-hover, #f5f5f5);
}

.epm-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 16px;
}

.epm-preset-card {
  border: 1px solid var(--epm-border, #e0e0e0);
  border-radius: 8px;
  padding: 12px 16px;
  cursor: pointer;
  transition: all 0.15s ease;
  background: var(--epm-card-bg, #fff);
}

.epm-preset-card:hover {
  border-color: #4a90d9;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.06);
}

.epm-preset-card.is-active {
  border-color: #4a90d9;
  background: var(--epm-active-bg, #f0f7ff);
}

.epm-preset-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 6px;
}

.epm-preset-title {
  display: flex;
  align-items: center;
  gap: 8px;
}

.epm-preset-name {
  font-weight: 500;
  font-size: 14px;
}

.epm-badge {
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 10px;
  background: var(--epm-badge-bg, #e8f4fd);
  color: var(--epm-badge-text, #0066cc);
}

.epm-badge-active {
  background: #4a90d9;
  color: #fff;
}

.epm-preset-actions {
  display: flex;
  gap: 4px;
}

.epm-btn-icon {
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  font-size: 14px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--epm-btn-icon-bg, #f0f0f0);
  color: var(--epm-text-muted, #666);
  transition: all 0.15s ease;
}

.epm-btn-icon:hover {
  background: var(--epm-btn-icon-hover, #e0e0e0);
}

.epm-btn-danger:hover {
  background: #fee;
  color: #c00;
}

.epm-preset-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: var(--epm-text-muted, #888);
}

.epm-empty {
  padding: 32px;
  text-align: center;
  color: var(--epm-text-muted, #999);
}

.epm-editor {
  border: 1px solid var(--epm-border, #ddd);
  border-radius: 10px;
  padding: 16px;
  background: var(--epm-editor-bg, #fafafa);
  margin-top: 16px;
}

.epm-editor-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 16px;
}

.epm-editor-header h4 {
  margin: 0;
  font-size: 16px;
}

.epm-editor-actions {
  display: flex;
  gap: 8px;
}

.epm-editor-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.epm-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.epm-field label {
  font-size: 13px;
  font-weight: 500;
  color: var(--epm-text, #555);
}

.epm-field input[type="text"],
.epm-field input[type="number"],
.epm-field select {
  padding: 8px 10px;
  border: 1px solid var(--epm-border, #ddd);
  border-radius: 6px;
  font-size: 13px;
  background: var(--epm-input-bg, #fff);
  color: var(--epm-text, #333);
}

.epm-field input:disabled,
.epm-field select:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.epm-field-row {
  display: flex;
  gap: 12px;
}

.epm-field-small {
  flex: 1;
}

.epm-checkbox-label {
  flex-direction: row !important;
  align-items: center;
  gap: 8px !important;
}

.epm-checkbox-label input[type="checkbox"] {
  width: 16px;
  height: 16px;
  accent-color: #4a90d9;
}

.epm-section-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--epm-text, #333);
  padding-top: 8px;
  border-top: 1px solid var(--epm-border, #eee);
}

.epm-textarea {
  padding: 8px 10px;
  border: 1px solid var(--epm-border, #ddd);
  border-radius: 6px;
  font-size: 12px;
  font-family: 'Monaco', 'Menlo', monospace;
  resize: vertical;
  background: var(--epm-input-bg, #fff);
  color: var(--epm-text, #333);
}

.epm-help-text {
  font-size: 11px;
  color: var(--epm-text-muted, #999);
}

.dark .export-preset-manager {
  color: var(--epm-text-dark, #e0e0e0);
}

.dark .epm-preset-card {
  background: var(--epm-card-bg-dark, #1e1e1e);
  border-color: var(--epm-border-dark, #333);
}

.dark .epm-editor {
  background: var(--epm-editor-bg-dark, #1a1a1a);
  border-color: var(--epm-border-dark, #333);
}
</style>
