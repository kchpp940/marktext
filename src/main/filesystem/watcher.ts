import path from 'path'
import fs from 'fs'
import fsPromises from 'fs/promises'
import log from 'electron-log'
import chokidar, { type FSWatcher } from 'chokidar'
import { exists } from 'common/filesystem'
import { hasMarkdownExtension, checkPathExcludePattern } from 'common/filesystem/paths'
import { getUniqueId } from '../utils'
import { loadMarkdownFile } from '../filesystem/markdown'
import { isLinux, isOsx } from '../config'
import type { BrowserWindow } from 'electron'
import type { LineEnding } from '@shared/types/files'

// TODO(refactor): Please see GH#1035.

export const WATCHER_STABILITY_THRESHOLD = 1000
export const WATCHER_STABILITY_POLL_INTERVAL = 150

/**
 * Window in which a buffered `unlink` can be paired with a subsequent `add`
 * to form a single `rename` event. On macOS / Windows a case-only rename
 * typically fires both events within ~50 ms, but we allow a generous window
 * to cover slow filesystems / cloud-synced folders.
 */
const RENAME_PAIR_WINDOW_MS = 300

const EVENT_NAME = {
  dir: 'mt::update-object-tree' as const,
  file: 'mt::update-file' as const
}

type WatchType = 'dir' | 'file'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Preferences = any

interface IgnoreEntry {
  windowId: number
  pathname: string
  duration: number
  start: Date
}

interface WatcherEntry {
  win: BrowserWindow
  watcher: FSWatcher
  pathname: string
  type: WatchType
  close: () => void
}

interface PendingUnlink {
  pathname: string
  type: WatchType
  timer: NodeJS.Timeout
  isMarkdown: boolean
  /**
   * Fingerprint captured at `add`/`change` time and retrieved from cache
   * when `unlink` fires (since stat'ing the old path at unlink time often
   * fails because the file is already gone).
   */
  fingerprint?: {
    ino: bigint
    size: number
    mtimeMs: number
    birthtimeMs: number
  }
}

/**
 * Capture a reliable "fingerprint" of a file for rename-pair matching.
 * Rename (including atomic replace via `mv`/`edit`) typically preserves
 * inode, size, and mtime on the same filesystem; birthtime is also stable
 * but not available on all platforms.
 */
const captureFingerprint = async(pathname: string): Promise<PendingUnlink['fingerprint']> => {
  try {
    const s = await fsPromises.stat(pathname)
    return {
      ino: s.ino,
      size: s.size,
      mtimeMs: s.mtimeMs,
      birthtimeMs: s.birthtimeMs
    }
  } catch {
    return undefined
  }
}

/**
 * Return true when the two fingerprints are "definitely the same file".
 * We only compare the fields that are stable across a rename operation
 * and require exact equality on inode + size to avoid false positives.
 * mtimeMs is used as a secondary guard; birthtimeMs is available on
 * macOS / Windows but not on all Linux filesystems so we don't require it.
 */
const fingerprintsMatch = (
  a: PendingUnlink['fingerprint'],
  b: PendingUnlink['fingerprint']
): boolean => {
  if (!a || !b) return false
  return a.ino === b.ino && a.size === b.size && a.mtimeMs === b.mtimeMs
}

const rename = (
  win: BrowserWindow,
  oldPathname: string,
  newPathname: string,
  type: WatchType,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  newFile: any
): void => {
  const change = {
    oldPathname,
    pathname: newPathname,
    name: path.basename(newPathname),
    birthTime: newFile?.birthTime,
    mtimeMs: newFile?.mtimeMs,
    isMarkdown: newFile?.isMarkdown,
    data: newFile?.data
  }
  win.webContents.send(EVENT_NAME[type], {
    type: 'rename',
    change
  })
}

const add = async(
  win: BrowserWindow,
  pathname: string,
  type: WatchType,
  endOfLine: LineEnding,
  autoGuessEncoding: boolean,
  trimTrailingNewline: number,
  autoNormalizeLineEndings: boolean
): Promise<void> => {
  const stats = await fsPromises.stat(pathname)
  const birthTime = stats.birthtime
  const mtimeMs = stats.mtimeMs
  const isMarkdown = hasMarkdownExtension(pathname)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const file: any = {
    pathname,
    name: path.basename(pathname),
    isFile: true,
    isDirectory: false,
    birthTime,
    mtimeMs,
    isMarkdown
  }
  if (isMarkdown) {
    // HACK: But this should be removed completely in #1034/#1035.
    try {
      const data = await loadMarkdownFile(
        pathname,
        endOfLine,
        autoGuessEncoding,
        trimTrailingNewline,
        autoNormalizeLineEndings
      )
      file.data = data
    } catch (err) {
      // Only notify user about opened files.
      if (type === 'file') {
        win.webContents.send('mt::show-notification', {
          title: 'Watcher I/O error',
          type: 'error',
          message: err instanceof Error ? err.message : String(err)
        })
        return
      }
    }
    win.webContents.send(EVENT_NAME[type], {
      type: 'add',
      change: file
    })
  }
}

const unlink = (win: BrowserWindow, pathname: string, type: WatchType): void => {
  const file = { pathname }
  win.webContents.send(EVENT_NAME[type], {
    type: 'unlink',
    change: file
  })
}

const change = async(
  win: BrowserWindow,
  pathname: string,
  type: WatchType,
  endOfLine: LineEnding,
  autoGuessEncoding: boolean,
  trimTrailingNewline: number,
  autoNormalizeLineEndings: boolean
): Promise<void> => {
  if (type === 'dir') {
    // Only send mtimeMs so the sidebar can re-sort; skip loading file content.
    try {
      const stats = await fsPromises.stat(pathname)
      win.webContents.send('mt::update-object-tree', {
        type: 'change',
        change: { pathname, mtimeMs: stats.mtimeMs }
      })
    } catch {
      // File may have been deleted between the event and the stat; ignore.
    }
    return
  }

  const isMarkdown = hasMarkdownExtension(pathname)
  if (isMarkdown) {
    try {
      const [data, stats] = await Promise.all([
        loadMarkdownFile(pathname, endOfLine, autoGuessEncoding, trimTrailingNewline, autoNormalizeLineEndings),
        fsPromises.stat(pathname)
      ])
      const file = { pathname, data, mtimeMs: stats.mtimeMs }
      win.webContents.send('mt::update-file', {
        type: 'change',
        change: file
      })
    } catch (err) {
      if (type === 'file') {
        win.webContents.send('mt::show-notification', {
          title: 'Watcher I/O error',
          type: 'error',
          message: err instanceof Error ? err.message : String(err)
        })
      }
    }
  }
}

const addDir = (win: BrowserWindow, pathname: string, type: WatchType): void => {
  if (type === 'file') return

  const directory = {
    pathname,
    name: path.basename(pathname),
    isCollapsed: true,
    isDirectory: true,
    isFile: false,
    isMarkdown: false,
    folders: [],
    files: []
  }

  win.webContents.send('mt::update-object-tree', {
    type: 'addDir',
    change: directory
  })
}

const unlinkDir = (win: BrowserWindow, pathname: string, type: WatchType): void => {
  if (type === 'file') return

  const directory = { pathname }
  win.webContents.send('mt::update-object-tree', {
    type: 'unlinkDir',
    change: directory
  })
}

class Watcher {
  private _preferences: Preferences
  private _ignoreChangeEvents: IgnoreEntry[]
  private _pendingUnlinks: PendingUnlink[]
  /**
   * Path → fingerprint cache, populated on `add`/`change` and read on
   * `unlink`. We cannot reliably stat the old pathname at unlink time
   * because the file is typically already gone (especially on fast
   * filesystems or when using atomic rename via editors like VS Code).
   */
  private _fingerprintCache: Map<string, PendingUnlink['fingerprint']>
  watchers: Record<string, WatcherEntry>

  constructor(preferences: Preferences) {
    this._preferences = preferences
    this._ignoreChangeEvents = []
    this._pendingUnlinks = []
    this._fingerprintCache = new Map()
    this.watchers = {}
  }

  /**
   * Attempt to pair an `add` event with a recently-buffered `unlink` to form
   * a single `rename` event.
   *
   * Matching criteria, in order of confidence:
   *  1. **Fingerprint match (strong)**: same inode, size and mtime — works for
   *     full renames within the same filesystem (most common case).
   *  2. **Case-only path match (weak)**: case-insensitive pathname equality
   *     (with optional birthtime confirmation) — handles case-only renames
   *     where the fingerprint may have been captured after the file was
   *     already gone on some filesystems.
   *
   * @param newFingerprint Fingerprint of the newly-added file.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private _tryPairRename(
    win: BrowserWindow,
    newPathname: string,
    type: WatchType,
    newFingerprint: PendingUnlink['fingerprint'],
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    newFile: any
  ): boolean {
    const newDirname = path.dirname(newPathname)
    const newName = path.basename(newPathname)

    for (let i = 0; i < this._pendingUnlinks.length; i++) {
      const pending = this._pendingUnlinks[i]
      if (pending.type !== type) continue

      const oldDirname = path.dirname(pending.pathname)
      const oldName = path.basename(pending.pathname)

      // --- Strong match: fingerprints match exactly (inode + size + mtime)
      if (fingerprintsMatch(pending.fingerprint, newFingerprint)) {
        // Rename across directories is valid on the same filesystem, but
        // MarkText's treeCtrl can't move nodes between folders yet, so we
        // only pair same-directory renames to avoid state corruption.
        if (oldDirname !== newDirname) continue

        clearTimeout(pending.timer)
        this._pendingUnlinks.splice(i, 1)
        rename(win, pending.pathname, newPathname, type, newFile)
        return true
      }

      // --- Weak match: same directory + case-insensitive name match
      const sameDir = oldDirname === newDirname
      const sameNameCi =
        oldName.length === newName.length &&
        oldName.toLowerCase() === newName.toLowerCase()
      const samePathCi = pending.pathname.toLowerCase() === newPathname.toLowerCase()

      if (sameDir && (sameNameCi || samePathCi)) {
        // Try to confirm with birthtime when available on both sides.
        if (pending.isMarkdown && newFile?.birthTime && pending.fingerprint) {
          const pendingBirth = pending.fingerprint.birthtimeMs
          const newBirth = new Date(newFile.birthTime).getTime()
          if (pendingBirth && newBirth && pendingBirth !== newBirth) {
            continue // Different files — skip.
          }
        }

        clearTimeout(pending.timer)
        this._pendingUnlinks.splice(i, 1)
        rename(win, pending.pathname, newPathname, type, newFile)
        return true
      }
    }
    return false
  }

  /**
   * Walk the watch path and pre-populate the fingerprint cache for all
   * existing markdown files (dir watch) or the single file (file watch).
   *
   * This must be called BEFORE the chokidar watcher starts emitting events,
   * so that a rename that happens immediately after project open can be
   * paired correctly.
   *
   * Uses synchronous fs APIs to guarantee the cache is ready before
   * chokidar begins processing the initial event batch.
   */
  private _prefillFingerprintCache(watchPath: string, type: WatchType): void {
    try {
      if (type === 'file') {
        const stats = fs.statSync(watchPath)
        if (hasMarkdownExtension(watchPath)) {
          this._fingerprintCache.set(watchPath, {
            ino: stats.ino,
            size: stats.size,
            mtimeMs: stats.mtimeMs,
            birthtimeMs: stats.birthtimeMs
          })
        }
        return
      }

      // Directory watch — recursively walk and stat markdown files.
      this._scanDirForFingerprints(watchPath)
    } catch {
      // Silently ignore errors (e.g. path doesn't exist yet); chokidar
      // will populate the cache via `add` events as files appear.
    }
  }

  /**
   * Recursively scan a directory and cache fingerprints for all markdown
   * files. Skips directories excluded by the watcher's ignore rules.
   */
  private _scanDirForFingerprints(dirPath: string): void {
    const excludePatterns = this._preferences.getItem('treePathExcludePatterns')
    let entries: fs.Dirent[]
    try {
      entries = fs.readdirSync(dirPath, { withFileTypes: true })
    } catch {
      return
    }

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name)

      // Skip standard ignore patterns.
      if (/(?:^|[/\\])(?:node_modules|(?:.+\.asar))/.test(fullPath)) continue
      if (excludePatterns && checkPathExcludePattern(fullPath, excludePatterns)) continue

      if (entry.isDirectory()) {
        this._scanDirForFingerprints(fullPath)
      } else if (entry.isFile() && hasMarkdownExtension(fullPath)) {
        try {
          const stats = fs.statSync(fullPath)
          this._fingerprintCache.set(fullPath, {
            ino: stats.ino,
            size: stats.size,
            mtimeMs: stats.mtimeMs,
            birthtimeMs: stats.birthtimeMs
          })
        } catch {
          // Skip files we can't stat.
        }
      }
    }
  }

  watch(win: BrowserWindow, watchPath: string, type: WatchType = 'dir'): () => void {
    const usePolling = isOsx ? true : this._preferences.getItem('watcherUsePolling')

    const id = getUniqueId()

    // Pre-populate the fingerprint cache with existing files BEFORE creating
    // the chokidar watcher. This ensures that if a file is renamed immediately
    // after the project opens, the unlink handler can find a cached fingerprint
    // and pair it with the subsequent add — instead of falling back to
    // separate unlink/add events.
    this._prefillFingerprintCache(watchPath, type)

    const watcher = chokidar.watch(watchPath, {
      ignored: (pathname: string, fileInfo?: { isDirectory: () => boolean }) => {
        if (!fileInfo) {
          return /(?:^|[/\\])(?:node_modules|(?:.+\.asar))/.test(pathname)
        }

        if (/(?:^|[/\\])(?:node_modules|(?:.+\.asar))/.test(pathname)) {
          return true
        }

        if (
          checkPathExcludePattern(pathname, this._preferences.getItem('treePathExcludePatterns'))
        ) {
          return true
        }
        if (fileInfo.isDirectory()) {
          return false
        }
        return !hasMarkdownExtension(pathname)
      },
      ignoreInitial: type === 'file',
      persistent: true,
      ignorePermissionErrors: true,

      depth: type === 'file' ? (isOsx ? 1 : 0) : undefined,

      // Please see GH#1043
      awaitWriteFinish: {
        stabilityThreshold: WATCHER_STABILITY_THRESHOLD,
        pollInterval: WATCHER_STABILITY_POLL_INTERVAL
      },

      usePolling
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- chokidar's `ignored` callback signature varies between versions; this options bag works at runtime but defies the bundled type
    } as any)

    let disposed = false
    let enospcReached = false
    let renameTimer: NodeJS.Timeout | null = null

    watcher
      .on('add', async(pathname: string) => {
        if (await this._shouldIgnoreEvent(win.id, pathname, type, usePolling)) {
          return
        }
        const { _preferences } = this
        const eol = _preferences.getPreferredEol() as LineEnding
        const { autoGuessEncoding, trimTrailingNewline, autoNormalizeLineEndings } =
          _preferences.getAll()

        // Build the file object first — we need its metadata for rename pairing.
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        let newFile: any = null
        const stats = await fsPromises.stat(pathname).catch(() => null)
        const isMarkdown = hasMarkdownExtension(pathname)
        if (stats) {
          newFile = {
            pathname,
            name: path.basename(pathname),
            isFile: true,
            isDirectory: false,
            birthTime: stats.birthtime,
            mtimeMs: stats.mtimeMs,
            isMarkdown
          }
          if (isMarkdown) {
            try {
              newFile.data = await loadMarkdownFile(
                pathname,
                eol,
                autoGuessEncoding,
                trimTrailingNewline,
                autoNormalizeLineEndings
              )
            } catch (err) {
              if (type === 'file') {
                win.webContents.send('mt::show-notification', {
                  title: 'Watcher I/O error',
                  type: 'error',
                  message: err instanceof Error ? err.message : String(err)
                })
                return
              }
              // For dir watches, emit add without data.
              newFile.data = undefined
            }
          }
        }

        // Build the fingerprint from the stats we already have.
        const newFingerprint: PendingUnlink['fingerprint'] = stats
          ? {
              ino: stats.ino,
              size: stats.size,
              mtimeMs: stats.mtimeMs,
              birthtimeMs: stats.birthtimeMs
            }
          : undefined

        // Try to pair with a recently buffered unlink first.
        const paired = this._tryPairRename(win, pathname, type, newFingerprint, newFile)
        if (paired) {
          // The file was renamed — update the cache key to the new pathname.
          // (The old entry would have been removed when the unlink was buffered.)
          if (newFingerprint) {
            this._fingerprintCache.set(pathname, newFingerprint)
          }
          return
        }

        // No matching unlink — cache the fingerprint and emit a plain `add` event.
        if (newFingerprint) {
          this._fingerprintCache.set(pathname, newFingerprint)
        }
        if (newFile) {
          win.webContents.send(EVENT_NAME[type], {
            type: 'add',
            change: newFile
          })
        }
      })
      .on('change', async(pathname: string) => {
        if (await this._shouldIgnoreEvent(win.id, pathname, type, usePolling)) {
          return
        }
        // Refresh the fingerprint cache on change (mtime/size may have changed).
        const stats = await fsPromises.stat(pathname).catch(() => null)
        if (stats) {
          this._fingerprintCache.set(pathname, {
            ino: stats.ino,
            size: stats.size,
            mtimeMs: stats.mtimeMs,
            birthtimeMs: stats.birthtimeMs
          })
        }
        const { _preferences } = this
        const eol = _preferences.getPreferredEol() as LineEnding
        const { autoGuessEncoding, trimTrailingNewline, autoNormalizeLineEndings } =
          _preferences.getAll()
        change(
          win,
          pathname,
          type,
          eol,
          autoGuessEncoding,
          trimTrailingNewline,
          autoNormalizeLineEndings
        )
      })
      .on('unlink', (pathname: string) => {
        // Buffer the unlink for a short window — if a matching `add` arrives
        // within the window, we emit `rename` instead; otherwise we emit `unlink`.
        const isMarkdown = hasMarkdownExtension(pathname)
        // Read the fingerprint from cache — the file is likely already gone
        // from disk by the time the unlink event fires, so stat'ing would fail.
        const fingerprint = this._fingerprintCache.get(pathname)
        // Remove from cache immediately — we keep the fingerprint in the
        // pending unlink entry for pairing, not in the main cache.
        this._fingerprintCache.delete(pathname)

        const timer = setTimeout(() => {
          const idx = this._pendingUnlinks.findIndex((p) => p.pathname === pathname && p.type === type)
          if (idx !== -1) {
            this._pendingUnlinks.splice(idx, 1)
          }
          unlink(win, pathname, type)
        }, RENAME_PAIR_WINDOW_MS)

        this._pendingUnlinks.push({
          pathname,
          type,
          timer,
          isMarkdown,
          fingerprint
        })
      })
      .on('addDir', (pathname: string) => addDir(win, pathname, type))
      .on('unlinkDir', (pathname: string) => unlinkDir(win, pathname, type))
      .on('raw', (event: string, subpath: string, details: unknown) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        if ((globalThis as any).MARKTEXT_DEBUG_VERBOSE >= 3) {
          console.log('watcher: ', event, subpath, details)
        }

        // Fix atomic rename on Linux (chokidar#591).
        if (isLinux && type === 'file' && event === 'rename') {
          if (renameTimer) {
            clearTimeout(renameTimer)
          }
          renameTimer = setTimeout(async() => {
            renameTimer = null
            if (disposed) {
              return
            }

            const fileExists = await exists(watchPath)
            if (fileExists) {
              watcher.unwatch(watchPath)
              watcher.add(watchPath)
            }
          }, 150)
        }
      })
      .on('error', (error: unknown) => {
        const code = (error as NodeJS.ErrnoException)?.code
        if (code === 'ENOSPC') {
          if (!enospcReached) {
            enospcReached = true
            log.warn('inotify limit reached: Too many file descriptors are opened.')

            win.webContents.send('mt::show-notification', {
              title: 'inotify limit reached',
              type: 'warning',
              message:
                'Cannot watch all files and file changes because too many file descriptors are opened.'
            })
          }
        } else {
          log.error('Error while watching files:', error)
        }
      })

    const closeFn = (): void => {
      disposed = true
      if (this.watchers[id]) {
        // Clear all fingerprint cache entries that fall under this watch path.
        // A directory watch may have cached many files; a file watch only one.
        for (const cachedPath of this._fingerprintCache.keys()) {
          if (
            cachedPath === watchPath ||
            cachedPath.startsWith(watchPath + path.sep)
          ) {
            this._fingerprintCache.delete(cachedPath)
          }
        }
        delete this.watchers[id]
      }
      if (renameTimer) {
        clearTimeout(renameTimer)
        renameTimer = null
      }
      watcher.close()
    }

    this.watchers[id] = {
      win,
      watcher,
      pathname: watchPath,
      type,
      close: closeFn
    }

    return closeFn
  }

  unwatch(win: BrowserWindow, watchPath: string, type: WatchType = 'dir'): void {
    for (const id of Object.keys(this.watchers)) {
      const w = this.watchers[id]
      if (w.win === win && w.pathname === watchPath && w.type === type) {
        // Clear fingerprint cache entries for this watch path.
        for (const cachedPath of this._fingerprintCache.keys()) {
          if (
            cachedPath === watchPath ||
            cachedPath.startsWith(watchPath + path.sep)
          ) {
            this._fingerprintCache.delete(cachedPath)
          }
        }
        w.watcher.close()
        delete this.watchers[id]
        break
      }
    }
  }

  unwatchByWindowId(windowId: number): void {
    const watchers: FSWatcher[] = []
    const watchIds: string[] = []
    const watchPaths: string[] = []
    for (const id of Object.keys(this.watchers)) {
      const w = this.watchers[id]
      if (w.win.id === windowId) {
        watchers.push(w.watcher)
        watchIds.push(id)
        watchPaths.push(w.pathname)
      }
    }
    if (watchers.length) {
      // Clear fingerprint cache entries for all watch paths from this window.
      for (const cachedPath of this._fingerprintCache.keys()) {
        for (const watchPath of watchPaths) {
          if (
            cachedPath === watchPath ||
            cachedPath.startsWith(watchPath + path.sep)
          ) {
            this._fingerprintCache.delete(cachedPath)
            break
          }
        }
      }
      watchIds.forEach((id) => delete this.watchers[id])
      watchers.forEach((watcher) => watcher.close())
    }
  }

  close(): void {
    Object.keys(this.watchers).forEach((id) => this.watchers[id].close())
    this.watchers = {}
    this._ignoreChangeEvents = []
    // Clear any pending rename-pair timers to avoid leaks.
    for (const pending of this._pendingUnlinks) {
      clearTimeout(pending.timer)
    }
    this._pendingUnlinks = []
    this._fingerprintCache.clear()
  }

  /**
   * Ignore the next changed event within a certain time for the current file
   * and window. Only valid for files and "add"/"change" events.
   */
  ignoreChangedEvent(
    windowId: number,
    pathname: string,
    duration: number = WATCHER_STABILITY_THRESHOLD + WATCHER_STABILITY_POLL_INTERVAL * 2
  ): void {
    this._ignoreChangeEvents.push({ windowId, pathname, duration, start: new Date() })
  }

  /**
   * Check whether we should ignore the current event because the file may be
   * changed from MarkText itself.
   *
   * NOTE: The ignore list is populated from `ignoreChangedEvent` (e.g. when
   * MarkText saves a file) and is keyed by the target pathname. We MUST
   * honor the ignore list for both 'file' and 'dir' watch types, because
   * when a project folder is open, the watched entry is the directory but
   * individual file changes within that directory still need to be
   * suppressed when the change originated from MarkText itself.
   */
  async _shouldIgnoreEvent(
    winId: number,
    pathname: string,
    _type: WatchType,
    usePolling: boolean
  ): Promise<boolean> {
    const { _ignoreChangeEvents } = this
    const currentTime = new Date()
    for (let i = 0; i < _ignoreChangeEvents.length; ++i) {
      const { windowId, pathname: pathToIgnore, start, duration } = _ignoreChangeEvents[i]
      if (windowId !== winId) continue

      // Match either the exact pathname or (on case-insensitive filesystems)
      // a case-differing variant, because chokidar may report the pathname
      // using a different casing than the one we stored.
      const isSamePath =
        pathToIgnore === pathname ||
        (pathToIgnore.length === pathname.length &&
          pathToIgnore.toLowerCase() === pathname.toLowerCase())
      if (!isSamePath) continue

      _ignoreChangeEvents.splice(i, 1)
      --i

      // Modification origin is the editor and we should ignore the event.
      if (currentTime.getTime() - start.getTime() < duration) {
        return true
      }

      // Try to catch cloud drives that emit the change event not
      // immediately or re-sync the change (GH#3044).
      if (!usePolling) {
        try {
          const fileInfo = await fsPromises.stat(pathname)
          if (fileInfo.mtime.getTime() - start.getTime() < duration) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            if ((globalThis as any).MARKTEXT_DEBUG_VERBOSE >= 3) {
              console.log(
                `Ignoring file event after "stat": current="${currentTime.toISOString()}", start="${start.toISOString()}", file="${fileInfo.mtime.toISOString()}".`
              )
            }
            return true
          }
        } catch (error) {
          console.error('Failed to "stat" file to determine modification time:', error)
        }
      }
    }
    return false
  }
}

export default Watcher
