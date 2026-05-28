import fs from 'fs'
import path from 'path'
import log from 'electron-log'
import type { ExportPreset, ExportPresetState } from 'common/exportPreset/types'
import { createEmptyExportPresetState, createDefaultPreset } from 'common/exportPreset/types'

const EXPORT_PRESET_FILE = 'export-presets.json'

class ExportPresetStore {
  private _filePath: string
  private _state: ExportPresetState
  private _saveTimer: ReturnType<typeof setTimeout> | null = null

  constructor(userDataPath: string) {
    this._filePath = path.join(userDataPath, EXPORT_PRESET_FILE)
    this._state = this._load()
  }

  get state(): ExportPresetState {
    return this._state
  }

  getAll(): ExportPreset[] {
    return this._state.presets
  }

  getById(id: string): ExportPreset | undefined {
    return this._state.presets.find(p => p.id === id)
  }

  getByType(exportType: 'pdf' | 'html'): ExportPreset[] {
    return this._state.presets.filter(p => p.exportType === exportType)
  }

  getActivePreset(): ExportPreset | undefined {
    if (this._state.activePresetId) {
      return this.getById(this._state.activePresetId)
    }
    return undefined
  }

  getActivePresetForType(exportType: 'pdf' | 'html'): ExportPreset | undefined {
    if (this._state.activePresetId) {
      const active = this.getById(this._state.activePresetId)
      if (active && active.exportType === exportType) {
        return active
      }
    }
    return this._state.presets.find(p => p.exportType === exportType && p.isDefault)
  }

  add(preset: ExportPreset): ExportPreset {
    this._state.presets.push(preset)
    this._scheduleSave()
    return preset
  }

  update(id: string, patch: Partial<ExportPreset>): ExportPreset | null {
    const index = this._state.presets.findIndex(p => p.id === id)
    if (index === -1) return null

    const existing = this._state.presets[index]
    this._state.presets[index] = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    }
    this._scheduleSave()
    return this._state.presets[index]
  }

  delete(id: string): boolean {
    const index = this._state.presets.findIndex(p => p.id === id)
    if (index === -1) return false

    const preset = this._state.presets[index]
    if (preset.isDefault) return false

    this._state.presets.splice(index, 1)

    if (this._state.activePresetId === id) {
      this._state.activePresetId = null
    }

    this._scheduleSave()
    return true
  }

  setActivePreset(id: string): boolean {
    const preset = this.getById(id)
    if (!preset) return false

    this._state.activePresetId = id
    this._scheduleSave()
    return true
  }

  duplicate(id: string): ExportPreset | null {
    const source = this.getById(id)
    if (!source) return null

    const now = Date.now()
    const copy: ExportPreset = {
      ...source,
      id: `preset-${now}-${Math.random().toString(36).slice(2, 8)}`,
      name: `${source.name} (Copy)`,
      isDefault: false,
      createdAt: now,
      updatedAt: now
    }

    return this.add(copy)
  }

  resetToDefaults(): ExportPresetState {
    this._state = createEmptyExportPresetState()
    this._scheduleSave()
    return this._state
  }

  resolveFileName(pattern: string, originalFileName: string): string {
    const now = new Date()
    const dateStr = now.toISOString().slice(0, 10)
    const datetimeStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19)
    const baseName = originalFileName.replace(/\.[^.]+$/, '')

    return pattern
      .replace('{filename}', baseName)
      .replace('{date}', dateStr)
      .replace('{datetime}', datetimeStr)
  }

  private _load(): ExportPresetState {
    try {
      if (fs.existsSync(this._filePath)) {
        const raw = fs.readFileSync(this._filePath, 'utf8')
        const parsed = JSON.parse(raw) as ExportPresetState
        if (parsed && Array.isArray(parsed.presets)) {
          return parsed
        }
      }
    } catch (err) {
      log.error('Failed to load export presets:', err)
    }

    const defaults = createEmptyExportPresetState()
    this._saveSync(defaults)
    return defaults
  }

  private _scheduleSave(): void {
    if (this._saveTimer) {
      clearTimeout(this._saveTimer)
    }
    this._saveTimer = setTimeout(() => {
      this._saveSync(this._state)
      this._saveTimer = null
    }, 300)
  }

  private _saveSync(state: ExportPresetState): void {
    try {
      fs.writeFileSync(this._filePath, JSON.stringify(state, null, 2), 'utf8')
    } catch (err) {
      log.error('Failed to save export presets:', err)
    }
  }
}

export default ExportPresetStore
