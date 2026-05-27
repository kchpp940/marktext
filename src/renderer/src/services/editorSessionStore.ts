import { ipcRenderer } from 'electron'
import type { SessionState, TabSession, WindowSession } from 'common/session/types'

type Listener = (state: SessionState) => void

const CHANNELS = {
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

const ASSET_CHANNELS = {
  CHECK_FILE_EXISTENCE: 'asset-panel:check-file-existence',
  SCAN_DIRECTORY_IMAGES: 'asset-panel:scan-directory-images',
  SCAN_ASSETS: 'asset-panel:scan-assets'
} as const

export class EditorSessionStore {
  private windowId: string
  private listeners: Set<Listener> = new Set()
  private onChanged = (_event: unknown, state: SessionState) => {
    for (const l of this.listeners) {
      try {
        l(state)
      } catch (err) {
        console.error('[EditorSessionStore] Listener error:', err)
      }
    }
  }

  constructor(windowId: string) {
    this.windowId = windowId
    ipcRenderer.on(CHANNELS.CHANGED, this.onChanged)
  }

  getWindowId(): string {
    return this.windowId
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  async getState(): Promise<SessionState> {
    return (await ipcRenderer.invoke(CHANNELS.GET)) as SessionState
  }

  async save(): Promise<void> {
    await ipcRenderer.invoke(CHANNELS.SAVE)
  }

  async getWindow(): Promise<WindowSession | null> {
    return (await ipcRenderer.invoke(CHANNELS.GET_WINDOW, this.windowId)) as WindowSession | null
  }

  setActiveWindow(): void {
    ipcRenderer.send(CHANNELS.SET_ACTIVE_WINDOW, this.windowId)
  }

  setBounds(
    bounds: { x: number; y: number; width: number; height: number } | null,
    isMaximized: boolean
  ): void {
    ipcRenderer.send(CHANNELS.SET_WINDOW_BOUNDS, this.windowId, bounds, isMaximized)
  }

  setRootDirectory(rootDirectory: string | null): void {
    ipcRenderer.send(CHANNELS.SET_ROOT_DIRECTORY, this.windowId, rootDirectory)
  }

  setActiveTab(tabId: string | null): void {
    ipcRenderer.send(CHANNELS.SET_ACTIVE_TAB, this.windowId, tabId)
  }

  addTab(tab: TabSession): void {
    ipcRenderer.send(CHANNELS.ADD_TAB, this.windowId, tab)
  }

  updateTab(tabId: string, patch: Partial<TabSession>): void {
    ipcRenderer.send(CHANNELS.UPDATE_TAB, this.windowId, tabId, patch)
  }

  removeTab(tabId: string): void {
    ipcRenderer.send(CHANNELS.REMOVE_TAB, this.windowId, tabId)
  }

  async getRecentDocuments(): Promise<string[]> {
    return (await ipcRenderer.invoke(CHANNELS.GET_RECENT)) as string[]
  }

  addRecentDocument(pathname: string): void {
    ipcRenderer.send(CHANNELS.ADD_RECENT, pathname)
  }

  removeRecentDocument(pathname: string): void {
    ipcRenderer.send(CHANNELS.REMOVE_RECENT, pathname)
  }

  setRecentDocuments(list: string[]): void {
    ipcRenderer.send(CHANNELS.SET_RECENT, list)
  }

  async checkFileExistence(filePaths: string[]): Promise<Record<string, boolean>> {
    return (await ipcRenderer.invoke(
      ASSET_CHANNELS.CHECK_FILE_EXISTENCE,
      filePaths
    )) as Record<string, boolean>
  }

  async scanDirectoryImages(
    dirPath: string,
    usedPaths: string[]
  ): Promise<Array<{ absolutePath: string; relativePath: string; category: string }>> {
    return (await ipcRenderer.invoke(
      ASSET_CHANNELS.SCAN_DIRECTORY_IMAGES,
      dirPath,
      usedPaths
    )) as Array<{ absolutePath: string; relativePath: string; category: string }>
  }

  async scanAssets(
    filePaths: string[],
    dirPath: string | null
  ): Promise<{
    fileExistenceMap: Record<string, boolean>
    unusedImages: Array<{ absolutePath: string; relativePath: string; category: string }>
  }> {
    return (await ipcRenderer.invoke(
      ASSET_CHANNELS.SCAN_ASSETS,
      filePaths,
      dirPath
    )) as {
      fileExistenceMap: Record<string, boolean>
      unusedImages: Array<{ absolutePath: string; relativePath: string; category: string }>
    }
  }

  dispose(): void {
    ipcRenderer.removeListener(CHANNELS.CHANGED, this.onChanged)
    this.listeners.clear()
  }
}
