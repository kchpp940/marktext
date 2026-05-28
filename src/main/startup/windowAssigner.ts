import log from 'electron-log'
import { isChildOfDirectory } from 'common/filesystem/paths'
import { WindowType } from '../windows/base'
import type {
  PathInfo,
  OpenPathPreferences,
  DirectoryOpenPlan,
  WindowAssignment,
  WindowOpenResult
} from './types'

interface WindowManagerLike {
  windows: Map<number, { type: WindowType; openedRootDirectory: string | null; bringToFront: () => void }>
  getActiveEditorId: () => number | null
  findBestWindowToOpenIn: (files: string[]) => Array<{ windowId: number | null; fileList: string[] }>
  get: (id: number) => { openTabsFromPaths: (paths: string[]) => void; bringToFront: () => void } | undefined
}

type CreateWindowFn = (rootDir: string | null, fileList: string[]) => void

export class WindowAssigner {
  static assign(
    pathsToOpen: PathInfo[],
    options: {
      openFilesInSameWindow: boolean
      openFilesInNewWindow: boolean
    },
    windowManager: WindowManagerLike,
    createWindow: CreateWindowFn
  ): void {
    const { openFilesInSameWindow, openFilesInNewWindow } = options

    log.debug(`[WindowAssigner] Assigning ${pathsToOpen.length} paths`, {
      openFilesInSameWindow,
      openFilesInNewWindow
    })

    const plan = WindowAssigner.createPlan(pathsToOpen, { openFilesInNewWindow }, windowManager)

    let { directoriesToOpen, filesToOpen } = plan
    const assignments: WindowAssignment[] = []

    const isFirstWindow = windowManager.getActiveEditorId() === null

    const assignResult = WindowAssigner.assignFilesToDirectories(
      directoriesToOpen,
      filesToOpen,
      openFilesInSameWindow,
      isFirstWindow
    )
    directoriesToOpen = assignResult.directoriesToOpen
    filesToOpen = assignResult.filesToOpen

    if (isFirstWindow && directoriesToOpen.length && filesToOpen.length) {
      directoriesToOpen[0].fileList.push(...filesToOpen)
      filesToOpen.length = 0
    } else {
      const windowList = windowManager.findBestWindowToOpenIn(filesToOpen)
      for (const item of windowList) {
        if (item.fileList.length === 0) continue
        assignments.push(item)
      }
      filesToOpen.length = 0
    }

    log.debug(`[WindowAssigner] Final plan:`, {
      assignments: assignments.length,
      directoriesToOpen: directoriesToOpen.length,
      remainingFiles: filesToOpen.length
    })

    for (const item of assignments) {
      if (item.fileList.length === 0) continue

      if (item.windowId !== null) {
        const window = windowManager.get(item.windowId)
        if (window) {
          window.openTabsFromPaths(item.fileList)
          window.bringToFront()
          log.debug(`[WindowAssigner] Opened ${item.fileList.length} tabs in window ${item.windowId}`)
          continue
        }
      }
      createWindow(null, item.fileList)
      log.debug(`[WindowAssigner] Created new window for ${item.fileList.length} files`)
    }

    for (const item of directoriesToOpen) {
      createWindow(item.rootDirectory, item.fileList)
      log.debug(`[WindowAssigner] Created new window for directory ${item.rootDirectory} with ${item.fileList.length} files`)
    }

    for (const pathname of filesToOpen) {
      createWindow(null, [pathname])
      log.debug(`[WindowAssigner] Created new window for file ${pathname}`)
    }

    pathsToOpen.length = 0
  }

  static createPlan(
    pathsToOpen: PathInfo[],
    preferences: OpenPathPreferences,
    windowManager: WindowManagerLike
  ): WindowOpenResult {
    const fileSet = new Set<string>()
    const directorySet = new Set<string>()
    for (const { isDir, path } of pathsToOpen) {
      if (isDir) {
        directorySet.add(path)
      } else {
        fileSet.add(path)
      }
    }

    for (const window of windowManager.windows.values()) {
      if (window.type === WindowType.EDITOR) {
        const { openedRootDirectory } = window
        if (openedRootDirectory && directorySet.has(openedRootDirectory)) {
          window.bringToFront()
          directorySet.delete(openedRootDirectory)
          log.debug(`[WindowAssigner] Directory ${openedRootDirectory} already open, bringing to front`)
        }
      }
    }

    const directoriesToOpen: DirectoryOpenPlan[] = Array.from(directorySet).map((dir) => ({
      rootDirectory: dir,
      fileList: []
    }))
    const filesToOpen = Array.from(fileSet)

    return {
      assignments: [],
      directoriesToOpen,
      filesToOpen
    }
  }

  static assignFilesToDirectories(
    directoriesToOpen: DirectoryOpenPlan[],
    filesToOpen: string[],
    openFilesInSameWindow: boolean,
    isFirstWindow: boolean
  ): { directoriesToOpen: DirectoryOpenPlan[]; filesToOpen: string[] } {
    if (openFilesInSameWindow) {
      if (directoriesToOpen.length) {
        directoriesToOpen[0].fileList.push(...filesToOpen)
        directoriesToOpen.length = 1
      } else {
        directoriesToOpen.push({ rootDirectory: null, fileList: [...filesToOpen] })
      }
      return { directoriesToOpen, filesToOpen: [] }
    }

    for (let i = 0; i < directoriesToOpen.length; ++i) {
      const { fileList, rootDirectory } = directoriesToOpen[i]
      let breakOuterLoop = false

      for (let j = 0; j < filesToOpen.length; ++j) {
        const pathname = filesToOpen[j]
        if (isChildOfDirectory(rootDirectory ?? '', pathname)) {
          if (isFirstWindow) {
            fileList.push(...filesToOpen)
            filesToOpen.length = 0
            breakOuterLoop = true
            break
          }
          fileList.push(pathname)
          filesToOpen.splice(j, 1)
          --j
        }
      }

      if (breakOuterLoop) break
    }

    if (isFirstWindow && directoriesToOpen.length && filesToOpen.length) {
      directoriesToOpen[0].fileList.push(...filesToOpen)
      filesToOpen.length = 0
    }

    return { directoriesToOpen, filesToOpen }
  }
}

export default WindowAssigner
