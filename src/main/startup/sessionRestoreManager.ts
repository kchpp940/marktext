import type { BrowserWindowConstructorOptions } from 'electron'
import log from 'electron-log'
import type {
  BufferStoreInfo,
  PathInfo,
  RestoreWindowPlan,
  RestoreResult,
  SessionRestoreSource,
  SessionSource
} from './types'

export type RestoreCreateWindowFn = (
  rootDirectory: string | null,
  fileList: string[],
  markdownList: string[],
  options: Partial<BrowserWindowConstructorOptions>,
  bufferStoreInfo: BufferStoreInfo | null
) => void

export class SessionRestoreManager {
  private bufferStore: SessionRestoreSource
  private sessionService: SessionSource
  private sessionLoaded: boolean = false

  constructor(bufferStore: SessionRestoreSource, sessionService: SessionSource) {
    this.bufferStore = bufferStore
    this.sessionService = sessionService
  }

  async prepareRestore(): Promise<RestoreResult> {
    log.info('[SessionRestoreManager] Preparing session restore...')

    const windows: RestoreWindowPlan[] = []

    try {
      const sessionState = await this.sessionService.load()
      this.sessionLoaded = true
      log.debug(`[SessionRestoreManager] Loaded session with ${sessionState.windows.length} windows`)

      const bufferStores = this.bufferStore.getAll()
      const bufferStoreList = Object.values(bufferStores) as BufferStoreInfo[]
      log.debug(`[SessionRestoreManager] Found ${bufferStoreList.length} buffer stores`)

      const sessionWindows = sessionState.windows
      const matchedBufferIds = new Set<string>()

      for (const sessionWin of sessionWindows) {
        const fileList = sessionWin.tabs
          .filter((t) => t.pathname)
          .map((t) => t.pathname!)

        const matchingBuffer = bufferStoreList.find(
          (b) => b.filePath === sessionWin.tabs.find((t) => t.pathname)?.pathname
        )

        if (matchingBuffer) {
          matchedBufferIds.add(matchingBuffer.id)
        }

        windows.push({
          type: 'session',
          rootDirectory: sessionWin.rootDirectory,
          fileList,
          bufferStoreInfo: matchingBuffer,
          windowBounds: sessionState.windows.length > 0 ? sessionWin.bounds : null,
          isMaximized: sessionWin.isMaximized,
          activeTabId: sessionWin.activeTabId
        })
      }

      for (const buffer of bufferStoreList) {
        if (matchedBufferIds.has(buffer.id)) continue

        windows.push({
          type: 'buffer',
          rootDirectory: null,
          fileList: buffer.filePath ? [buffer.filePath] : [],
          bufferStoreInfo: buffer
        })
      }

      log.info(`[SessionRestoreManager] Prepared ${windows.length} windows for restore`)

      return {
        windows,
        hasRestorableState: windows.length > 0,
        shouldClearBuffers: false
      }
    } catch (err) {
      log.error('[SessionRestoreManager] Failed to prepare restore:', err)
      return {
        windows: [],
        hasRestorableState: false,
        shouldClearBuffers: true
      }
    }
  }

  executeRestore(
    restoreResult: RestoreResult,
    createWindow: RestoreCreateWindowFn
  ): { windowsCreated: number } {
    if (!restoreResult.hasRestorableState) {
      log.info('[SessionRestoreManager] No restorable state, nothing to execute')
      return { windowsCreated: 0 }
    }

    log.info(`[SessionRestoreManager] Executing restore for ${restoreResult.windows.length} windows`)
    let count = 0

    for (const plan of restoreResult.windows) {
      const windowOptions: Partial<BrowserWindowConstructorOptions> = {}
      if (plan.windowBounds) {
        windowOptions.x = plan.windowBounds.x
        windowOptions.y = plan.windowBounds.y
        windowOptions.width = plan.windowBounds.width
        windowOptions.height = plan.windowBounds.height
      }
      if (plan.isMaximized !== undefined) {
        windowOptions.show = !plan.isMaximized
      }

      createWindow(
        plan.rootDirectory,
        plan.fileList,
        [],
        windowOptions,
        plan.bufferStoreInfo ?? null
      )

      log.debug(`[SessionRestoreManager] Restored window ${count + 1}:`, {
        type: plan.type,
        rootDir: plan.rootDirectory,
        fileCount: plan.fileList.length,
        hasBuffer: !!plan.bufferStoreInfo
      })

      count++
    }

    const restoredPaths = restoreResult.windows
      .filter((w) => w.fileList.length > 0)
      .flatMap((w) => w.fileList.map((p) => ({ isDir: false, path: p })))
    this.recordRecentDocuments(restoredPaths)

    return { windowsCreated: count }
  }

  prepareForOpenPaths(paths: PathInfo[]): void {
    this.bufferStore.clearBufferStoresWithAllSaved()
    this.recordRecentDocuments(paths)
  }

  private recordRecentDocuments(paths: Array<{ isDir: boolean; path: string }>): void {
    for (const p of paths) {
      if (!p.isDir) {
        this.sessionService.addRecentDocument(p.path)
      }
    }
  }

  getRecentDocuments(count: number = 10): string[] {
    const recents = this.sessionService.getState().recentDocuments
    return recents.slice(0, count)
  }

  isSessionLoaded(): boolean {
    return this.sessionLoaded
  }
}

export const createSessionRestoreManager = (
  bufferStore: SessionRestoreSource,
  sessionService: SessionSource
): SessionRestoreManager => {
  return new SessionRestoreManager(bufferStore, sessionService)
}

export default SessionRestoreManager
