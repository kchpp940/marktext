import { ipcMain } from 'electron'
import log from 'electron-log'
import type ExportPresetStore from './exportPresetStore'
import type { ExportPreset } from 'common/exportPreset/types'
import { createDefaultPreset } from 'common/exportPreset/types'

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

export class ExportPresetIpc {
  private _store: ExportPresetStore
  private _windows: Set<Electron.BrowserWindow> = new Set()

  constructor(store: ExportPresetStore) {
    this._store = store
    this._registerHandlers()
  }

  addWindow(win: Electron.BrowserWindow): void {
    this._windows.add(win)
    win.on('closed', () => {
      this._windows.delete(win)
    })
  }

  private _broadcastChange(): void {
    const state = this._store.state
    for (const win of this._windows) {
      if (!win.isDestroyed()) {
        win.webContents.send(CHANNELS.CHANGED, state)
      }
    }
  }

  private _registerHandlers(): void {
    ipcMain.handle(CHANNELS.GET_ALL, async () => {
      return this._store.getAll()
    })

    ipcMain.handle(CHANNELS.GET_BY_ID, async (_event, id: string) => {
      return this._store.getById(id)
    })

    ipcMain.handle(CHANNELS.GET_BY_TYPE, async (_event, exportType: 'pdf' | 'html') => {
      return this._store.getByType(exportType)
    })

    ipcMain.handle(CHANNELS.GET_ACTIVE, async () => {
      return this._store.getActivePreset()
    })

    ipcMain.handle(CHANNELS.GET_ACTIVE_FOR_TYPE, async (_event, exportType: 'pdf' | 'html') => {
      return this._store.getActivePresetForType(exportType)
    })

    ipcMain.handle(CHANNELS.ADD, async (_event, preset: ExportPreset) => {
      const result = this._store.add(preset)
      this._broadcastChange()
      return result
    })

    ipcMain.handle(CHANNELS.UPDATE, async (_event, id: string, patch: Partial<ExportPreset>) => {
      const result = this._store.update(id, patch)
      this._broadcastChange()
      return result
    })

    ipcMain.handle(CHANNELS.DELETE, async (_event, id: string) => {
      const result = this._store.delete(id)
      if (result) {
        this._broadcastChange()
      }
      return result
    })

    ipcMain.handle(CHANNELS.SET_ACTIVE, async (_event, id: string) => {
      const result = this._store.setActivePreset(id)
      if (result) {
        this._broadcastChange()
      }
      return result
    })

    ipcMain.handle(CHANNELS.DUPLICATE, async (_event, id: string) => {
      const result = this._store.duplicate(id)
      if (result) {
        this._broadcastChange()
      }
      return result
    })

    ipcMain.handle(CHANNELS.RESET, async () => {
      const result = this._store.resetToDefaults()
      this._broadcastChange()
      return result
    })

    ipcMain.handle(CHANNELS.CREATE_DEFAULT, async (_event, exportType: 'pdf' | 'html') => {
      return createDefaultPreset(exportType)
    })

    ipcMain.handle(CHANNELS.RESOLVE_FILENAME, async (_event, pattern: string, originalName: string) => {
      return this._store.resolveFileName(pattern, originalName)
    })

    log.info('Export preset IPC handlers registered')
  }
}

export { CHANNELS }
export default ExportPresetIpc
