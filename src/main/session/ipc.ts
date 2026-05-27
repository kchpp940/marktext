import { ipcMain, BrowserWindow } from 'electron'
import log from 'electron-log'
import { getSessionService } from './sessionService'
import type { SessionState, TabSession } from 'common/session/types'

export const SESSION_CHANNELS = {
  GET: 'session:get',
  SAVE: 'session:save',
  GET_WINDOW: 'session:get-window',
  SET_ACTIVE_WINDOW: 'session:set-active-window',
  SET_WINDOW_BOUNDS: 'session:set-window-bounds',
  SET_ROOT_DIRECTORY: 'session:set-root-directory',
  SET_ACTIVE_TAB: 'session:set-active-tab',
  ADD_TAB: 'session:add-tab',
  UPDATE_TAB: 'session:update-tab',
  REMOVE_TAB: 'session:remove-tab',
  GET_RECENT: 'session:get-recent',
  ADD_RECENT: 'session:add-recent',
  REMOVE_RECENT: 'session:remove-recent',
  SET_RECENT: 'session:set-recent',
  CHANGED: 'session:changed'
} as const

export const registerSessionIpc = (): void => {
  const service = getSessionService()

  service.onChange((state: SessionState) => {
    for (const win of BrowserWindow.getAllWindows()) {
      try {
        win.webContents.send(SESSION_CHANNELS.CHANGED, state)
      } catch (err) {
        log.error('[SessionIPC] Broadcast failed:', err)
      }
    }
  })

  service.onFileMissing((info) => {
    for (const win of BrowserWindow.getAllWindows()) {
      try {
        win.webContents.send('session:file-missing', info)
      } catch (err) {
        log.error('[SessionIPC] File-missing broadcast failed:', err)
      }
    }
  })

  ipcMain.handle(SESSION_CHANNELS.GET, () => {
    return service.getState()
  })

  ipcMain.handle(SESSION_CHANNELS.SAVE, async () => {
    await service.save(true)
    return true
  })

  ipcMain.handle(SESSION_CHANNELS.GET_WINDOW, (_e, windowId: string) => {
    return service.getWindow(windowId) ?? null
  })

  ipcMain.on(SESSION_CHANNELS.SET_ACTIVE_WINDOW, (_e, windowId: string) => {
    service.setActiveWindow(windowId)
  })

  ipcMain.on(
    SESSION_CHANNELS.SET_WINDOW_BOUNDS,
    (
      _e,
      windowId: string,
      bounds: { x: number; y: number; width: number; height: number } | null,
      isMaximized: boolean
    ) => {
      service.setWindowBounds(windowId, bounds, isMaximized)
    }
  )

  ipcMain.on(SESSION_CHANNELS.SET_ROOT_DIRECTORY, (_e, windowId: string, rootDirectory: string | null) => {
    service.setRootDirectory(windowId, rootDirectory)
  })

  ipcMain.on(SESSION_CHANNELS.SET_ACTIVE_TAB, (_e, windowId: string, tabId: string | null) => {
    service.setActiveTab(windowId, tabId)
  })

  ipcMain.on(SESSION_CHANNELS.ADD_TAB, (_e, windowId: string, tab: TabSession) => {
    service.addTab(windowId, tab)
  })

  ipcMain.on(
    SESSION_CHANNELS.UPDATE_TAB,
    (_e, windowId: string, tabId: string, patch: Partial<TabSession>) => {
      service.updateTab(windowId, tabId, patch)
    }
  )

  ipcMain.on(SESSION_CHANNELS.REMOVE_TAB, (_e, windowId: string, tabId: string) => {
    service.removeTab(windowId, tabId)
  })

  ipcMain.handle(SESSION_CHANNELS.GET_RECENT, () => {
    return service.getState().recentDocuments
  })

  ipcMain.on(SESSION_CHANNELS.ADD_RECENT, (_e, pathname: string) => {
    service.addRecentDocument(pathname)
  })

  ipcMain.on(SESSION_CHANNELS.REMOVE_RECENT, (_e, pathname: string) => {
    service.removeRecentDocument(pathname)
  })

  ipcMain.on(SESSION_CHANNELS.SET_RECENT, (_e, list: string[]) => {
    service.setRecentDocuments(list)
  })
}
