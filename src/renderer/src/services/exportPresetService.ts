import { ipcRenderer } from 'electron'
import type { ExportPreset, ExportPresetState } from 'common/exportPreset/types'

const CHANNELS = {
  GET_ALL: 'export-preset:get-all',
  GET_BY_ID: 'export-preset:get-by-id',
  GET_BY_TYPE: 'export-preset:get-by-type',
  GET_ACTIVE: 'export-preset:get-active',
  GET_ACTIVE_FOR_TYPE: 'export-preset:get-active-for-type',
  ADD: 'export-preset:add',
  UPDATE: 'export-preset:update',
  DELETE: 'export-preset:delete',
  SET_ACTIVE: 'export-preset:set-active',
  DUPLICATE: 'export-preset:duplicate',
  RESET: 'export-preset:reset',
  CREATE_DEFAULT: 'export-preset:create-default',
  RESOLVE_FILENAME: 'export-preset:resolve-filename',
  CHANGED: 'export-preset:changed'
} as const

type ChangeListener = (state: ExportPresetState) => void

class ExportPresetService {
  private _listeners: Set<ChangeListener> = new Set()

  constructor() {
    ipcRenderer.on(CHANNELS.CHANGED, (_event, state: ExportPresetState) => {
      for (const listener of this._listeners) {
        try {
          listener(state)
        } catch (err) {
          console.error('[ExportPresetService] Listener error:', err)
        }
      }
    })
  }

  onChange(listener: ChangeListener): () => void {
    this._listeners.add(listener)
    return () => {
      this._listeners.delete(listener)
    }
  }

  async getAll(): Promise<ExportPreset[]> {
    return ipcRenderer.invoke(CHANNELS.GET_ALL) as Promise<ExportPreset[]>
  }

  async getById(id: string): Promise<ExportPreset | undefined> {
    return ipcRenderer.invoke(CHANNELS.GET_BY_ID, id) as Promise<ExportPreset | undefined>
  }

  async getByType(exportType: 'pdf' | 'html'): Promise<ExportPreset[]> {
    return ipcRenderer.invoke(CHANNELS.GET_BY_TYPE, exportType) as Promise<ExportPreset[]>
  }

  async getActivePreset(): Promise<ExportPreset | undefined> {
    return ipcRenderer.invoke(CHANNELS.GET_ACTIVE) as Promise<ExportPreset | undefined>
  }

  async getActivePresetForType(exportType: 'pdf' | 'html'): Promise<ExportPreset | undefined> {
    return ipcRenderer.invoke(CHANNELS.GET_ACTIVE_FOR_TYPE, exportType) as Promise<ExportPreset | undefined>
  }

  async add(preset: ExportPreset): Promise<ExportPreset> {
    return ipcRenderer.invoke(CHANNELS.ADD, preset) as Promise<ExportPreset>
  }

  async update(id: string, patch: Partial<ExportPreset>): Promise<ExportPreset | null> {
    return ipcRenderer.invoke(CHANNELS.UPDATE, id, patch) as Promise<ExportPreset | null>
  }

  async delete(id: string): Promise<boolean> {
    return ipcRenderer.invoke(CHANNELS.DELETE, id) as Promise<boolean>
  }

  async setActive(id: string): Promise<boolean> {
    return ipcRenderer.invoke(CHANNELS.SET_ACTIVE, id) as Promise<boolean>
  }

  async duplicate(id: string): Promise<ExportPreset | null> {
    return ipcRenderer.invoke(CHANNELS.DUPLICATE, id) as Promise<ExportPreset | null>
  }

  async resetToDefaults(): Promise<ExportPresetState> {
    return ipcRenderer.invoke(CHANNELS.RESET) as Promise<ExportPresetState>
  }

  async createDefault(exportType: 'pdf' | 'html'): Promise<ExportPreset> {
    return ipcRenderer.invoke(CHANNELS.CREATE_DEFAULT, exportType) as Promise<ExportPreset>
  }

  async resolveFileName(pattern: string, originalName: string): Promise<string> {
    return ipcRenderer.invoke(CHANNELS.RESOLVE_FILENAME, pattern, originalName) as Promise<string>
  }
}

export const exportPresetService = new ExportPresetService()
export default ExportPresetService
