import path from 'path'
import fs from 'fs'
import fsPromises from 'fs/promises'
import { EventEmitter } from 'events'
import chokidar from 'chokidar'
import log from 'electron-log'
import {
  SESSION_FILE_NAME,
  SESSION_VERSION,
  createEmptySession,
  createEmptyWindow,
  type SessionState,
  type TabSession,
  type WindowSession
} from 'common/session/types'

type Listener = (session: SessionState) => void

type FileChangeInfo = {
  windowId: string
  tabId: string
  reason: 'deleted' | 'moved'
  pathname: string
}

export class SessionService extends EventEmitter {
  private filePath: string
  private state: SessionState
  private watcher: chokidar.FSWatcher | null = null
  private watchedPaths: Map<string, Set<string>> = new Map()
  private saveTimer: ReturnType<typeof setTimeout> | null = null
  private saveDebounceMs = 250

  constructor(userDataPath: string) {
    super()
    this.filePath = path.join(userDataPath, SESSION_FILE_NAME)
    this.state = createEmptySession()
  }

  getState(): SessionState {
    return this.state
  }

  getWindow(windowId: string): WindowSession | undefined {
    return this.state.windows.find((w) => w.id === windowId)
  }

  getOrCreateWindow(windowId: string): WindowSession {
    let win = this.getWindow(windowId)
    if (!win) {
      win = createEmptyWindow(windowId)
      this.state.windows.push(win)
    }
    return win
  }

  addWindow(windowId: string): WindowSession {
    const win = createEmptyWindow(windowId)
    this.state.windows.push(win)
    this._scheduleSave()
    this._emitChanged()
    return win
  }

  removeWindow(windowId: string): void {
    const idx = this.state.windows.findIndex((w) => w.id === windowId)
    if (idx === -1) return
    const removed = this.state.windows[idx]
    this._stopWatchingWindow(removed)
    this.state.windows.splice(idx, 1)
    if (this.state.activeWindowId === windowId) {
      this.state.activeWindowId = this.state.windows[0]?.id ?? null
    }
    this._scheduleSave()
    this._emitChanged()
  }

  setActiveWindow(windowId: string): void {
    if (this.state.activeWindowId === windowId) return
    this.state.activeWindowId = windowId
    this._scheduleSave()
    this._emitChanged()
  }

  setRootDirectory(windowId: string, rootDirectory: string | null): void {
    const win = this.getOrCreateWindow(windowId)
    if (win.rootDirectory === rootDirectory) return
    win.rootDirectory = rootDirectory
    this._scheduleSave()
    this._emitChanged()
  }

  setWindowBounds(
    windowId: string,
    bounds: { x: number; y: number; width: number; height: number } | null,
    isMaximized: boolean
  ): void {
    const win = this.getOrCreateWindow(windowId)
    win.bounds = bounds
    win.isMaximized = isMaximized
    this._scheduleSave()
  }

  setActiveTab(windowId: string, tabId: string | null): void {
    const win = this.getOrCreateWindow(windowId)
    if (win.activeTabId === tabId) return
    win.activeTabId = tabId
    this._scheduleSave()
    this._emitChanged()
  }

  addTab(windowId: string, tab: TabSession): void {
    const win = this.getOrCreateWindow(windowId)
    const existing = win.tabs.find((t) => t.id === tab.id)
    if (!existing) {
      win.tabs.push(tab)
    }
    if (!win.activeTabId) {
      win.activeTabId = tab.id
    }
    this._watchTabPath(windowId, tab)
    this._scheduleSave()
    this._emitChanged()
  }

  updateTab(windowId: string, tabId: string, patch: Partial<TabSession>): void {
    const win = this.getOrCreateWindow(windowId)
    const tab = win.tabs.find((t) => t.id === tabId)
    if (!tab) return
    const prevPathname = tab.pathname
    Object.assign(tab, patch)
    if (patch.pathname !== undefined && patch.pathname !== prevPathname) {
      this._unwatchTabPath(windowId, tabId, prevPathname)
      if (patch.pathname) {
        this._watchTabPath(windowId, tab)
      }
    }
    this._scheduleSave()
    this._emitChanged()
  }

  removeTab(windowId: string, tabId: string): void {
    const win = this.getWindow(windowId)
    if (!win) return
    const idx = win.tabs.findIndex((t) => t.id === tabId)
    if (idx === -1) return
    const [removed] = win.tabs.splice(idx, 1)
    this._unwatchTabPath(windowId, tabId, removed.pathname)
    if (win.activeTabId === tabId) {
      win.activeTabId = win.tabs[0]?.id ?? null
    }
    this._scheduleSave()
    this._emitChanged()
  }

  setRecentDocuments(list: string[]): void {
    if (this.state.recentDocuments.length === list.length &&
      this.state.recentDocuments.every((p, i) => p === list[i])) {
      return
    }
    this.state.recentDocuments = list
    this._scheduleSave()
    this._emitChanged()
  }

  addRecentDocument(pathname: string): void {
    const list = this.state.recentDocuments.filter((p) => p !== pathname)
    list.unshift(pathname)
    this.state.recentDocuments = list.slice(0, 50)
    this._scheduleSave()
    this._emitChanged()
  }

  removeRecentDocument(pathname: string): void {
    const list = this.state.recentDocuments.filter((p) => p !== pathname)
    this.state.recentDocuments = list
    this._scheduleSave()
    this._emitChanged()
  }

  async load(): Promise<SessionState> {
    try {
      if (!fs.existsSync(this.filePath)) {
        this.state = createEmptySession()
        return this.state
      }
      const raw = await fsPromises.readFile(this.filePath, 'utf8')
      const parsed = JSON.parse(raw) as SessionState
      if (!parsed || typeof parsed !== 'object') {
        this.state = createEmptySession()
      } else {
        this.state = {
          version: parsed.version ?? SESSION_VERSION,
          lastSaveTimestamp: parsed.lastSaveTimestamp ?? 0,
          activeWindowId: parsed.activeWindowId ?? null,
          recentDocuments: Array.isArray(parsed.recentDocuments) ? parsed.recentDocuments : [],
          windows: Array.isArray(parsed.windows) ? parsed.windows : []
        }
      }
      this._rebuildWatchers()
      this._emitChanged()
      return this.state
    } catch (err) {
      log.error('[SessionService] Failed to load session:', err)
      this.state = createEmptySession()
      return this.state
    }
  }

  async save(immediate = false): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    if (immediate) {
      await this._write()
    } else {
      this.saveTimer = setTimeout(() => {
        this.saveTimer = null
        this._write().catch((err) => log.error('[SessionService] Save failed:', err))
      }, this.saveDebounceMs)
    }
  }

  async flush(): Promise<void> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer)
      this.saveTimer = null
    }
    await this._write()
  }

  dispose(): void {
    this._stopAllWatchers()
    this.removeAllListeners()
  }

  onChange(listener: Listener): () => void {
    this.on('changed', listener)
    return () => this.off('changed', listener)
  }

  onFileMissing(listener: (info: FileChangeInfo) => void): () => void {
    this.on('file-missing', listener)
    return () => this.off('file-missing', listener)
  }

  private _emitChanged(): void {
    this.emit('changed', this.state)
  }

  private _scheduleSave(): void {
    this.state.lastSaveTimestamp = Date.now()
    this.save(false).catch((err) => log.error('[SessionService] Schedule save failed:', err))
  }

  private async _write(): Promise<void> {
    try {
      const dir = path.dirname(this.filePath)
      if (!fs.existsSync(dir)) {
        await fsPromises.mkdir(dir, { recursive: true })
      }
      const data = JSON.stringify(this.state, null, 2)
      await fsPromises.writeFile(this.filePath, data, 'utf8')
    } catch (err) {
      log.error('[SessionService] Write failed:', err)
    }
  }

  private _ensureWatcher(): chokidar.FSWatcher {
    if (!this.watcher) {
      this.watcher = chokidar.watch([], {
        ignoreInitial: true,
        persistent: false,
        followSymlinks: false
      })
      this.watcher.on('unlink', (absPath: string) => this._handleUnlink(absPath))
      this.watcher.on('add', (absPath: string) => this._handleAdd(absPath))
    }
    return this.watcher
  }

  private _handleUnlink(absPath: string): void {
    for (const win of this.state.windows) {
      for (const tab of win.tabs) {
        if (tab.pathname === absPath && !tab.missingReason) {
          tab.missingReason = 'deleted'
          log.info(`[SessionService] File deleted: ${absPath}`)
          this.emit('file-missing', {
            windowId: win.id,
            tabId: tab.id,
            reason: 'deleted',
            pathname: absPath
          })
        }
      }
    }
  }

  private _handleAdd(absPath: string): void {
    for (const win of this.state.windows) {
      for (const tab of win.tabs) {
        if (tab.pathname === absPath && tab.missingReason === 'deleted') {
          tab.missingReason = null
        }
      }
    }
  }

  private _watchTabPath(windowId: string, tab: TabSession): void {
    if (!tab.pathname) return
    const key = `${windowId}:${tab.id}`
    if (!this.watchedPaths.has(key)) {
      this.watchedPaths.set(key, new Set())
    }
    const set = this.watchedPaths.get(key)!
    if (!set.has(tab.pathname)) {
      set.add(tab.pathname)
      this._ensureWatcher().add(tab.pathname)
    }
  }

  private _unwatchTabPath(windowId: string, tabId: string, pathname: string | null): void {
    if (!pathname) return
    const key = `${windowId}:${tabId}`
    const set = this.watchedPaths.get(key)
    if (!set) return
    set.delete(pathname)
    if (this.watcher) {
      this.watcher.unwatch(pathname)
    }
    if (set.size === 0) {
      this.watchedPaths.delete(key)
    }
  }

  private _stopWatchingWindow(win: WindowSession): void {
    for (const tab of win.tabs) {
      this._unwatchTabPath(win.id, tab.id, tab.pathname)
    }
  }

  private _stopAllWatchers(): void {
    if (this.watcher) {
      this.watcher.close().catch((err) => log.error('[SessionService] Watcher close failed:', err))
      this.watcher = null
    }
    this.watchedPaths.clear()
  }

  private _rebuildWatchers(): void {
    this._stopAllWatchers()
    for (const win of this.state.windows) {
      for (const tab of win.tabs) {
        if (tab.pathname) {
          const key = `${win.id}:${tab.id}`
          if (!this.watchedPaths.has(key)) {
            this.watchedPaths.set(key, new Set())
          }
          this.watchedPaths.get(key)!.add(tab.pathname)
          this._ensureWatcher().add(tab.pathname)
        }
      }
    }
  }
}

let defaultInstance: SessionService | null = null

export const createSessionService = (userDataPath: string): SessionService => {
  defaultInstance = new SessionService(userDataPath)
  return defaultInstance
}

export const getSessionService = (): SessionService => {
  if (!defaultInstance) {
    throw new Error('SessionService not initialized. Call createSessionService first.')
  }
  return defaultInstance
}
