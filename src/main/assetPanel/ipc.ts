import { ipcMain } from 'electron'
import fs from 'fs'
import path from 'path'
import log from 'electron-log'
import {
  cleanFilePrefix,
  toUnixPath,
  hasImageExtension,
  convertToRelative
} from 'common/pathUtils'

export const ASSET_PANEL_CHANNELS = {
  CHECK_FILE_EXISTENCE: 'asset-panel:check-file-existence',
  SCAN_DIRECTORY_IMAGES: 'asset-panel:scan-directory-images',
  SCAN_ASSETS: 'asset-panel:scan-assets'
} as const

interface UnusedImage {
  absolutePath: string
  relativePath: string
  category: string
}

const scanDirForUnused = (
  currentPath: string,
  usedSet: Set<string>,
  baseDir: string
): UnusedImage[] => {
  const unusedImages: UnusedImage[] = []

  const scanDir = (dirPath: string) => {
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true })
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name)
        if (entry.isDirectory()) {
          if (!entry.name.startsWith('.') && entry.name !== 'node_modules') {
            scanDir(fullPath)
          }
        } else if (entry.isFile() && hasImageExtension(entry.name)) {
          const normalizedPath = toUnixPath(fullPath)
          if (!usedSet.has(normalizedPath)) {
            unusedImages.push({
              absolutePath: normalizedPath,
              relativePath: convertToRelative(fullPath, baseDir),
              category: 'unused'
            })
          }
        }
      }
    } catch {
      // skip unreadable directories
    }
  }

  try {
    const stat = fs.statSync(currentPath)
    if (stat.isDirectory()) {
      scanDir(currentPath)
    }
  } catch {
    log.warn(`[AssetPanel] Cannot scan directory: ${currentPath}`)
  }

  return unusedImages
}

const checkFileExistence = (filePaths: string[]): Record<string, boolean> => {
  const result: Record<string, boolean> = {}
  for (const filePath of filePaths) {
    const cleanPath = cleanFilePrefix(filePath)
    try {
      result[filePath] = fs.existsSync(cleanPath)
    } catch {
      result[filePath] = false
    }
  }
  return result
}

export const registerAssetPanelIpc = (): void => {
  ipcMain.handle(
    ASSET_PANEL_CHANNELS.CHECK_FILE_EXISTENCE,
    async (_event, filePaths: string[]) => {
      return checkFileExistence(filePaths)
    }
  )

  ipcMain.handle(
    ASSET_PANEL_CHANNELS.SCAN_DIRECTORY_IMAGES,
    async (_event, dirPath: string, usedPaths: string[]) => {
      const cleanDir = cleanFilePrefix(dirPath)
      const usedSet = new Set(usedPaths.map(toUnixPath))
      return scanDirForUnused(cleanDir, usedSet, cleanDir)
    }
  )

  ipcMain.handle(
    ASSET_PANEL_CHANNELS.SCAN_ASSETS,
    async (_event, filePaths: string[], dirPath: string | null) => {
      const fileExistenceMap = checkFileExistence(filePaths)

      let unusedImages: UnusedImage[] = []

      if (dirPath) {
        const usedSet = new Set(filePaths.map(toUnixPath))
        const cleanDir = cleanFilePrefix(dirPath)
        unusedImages = scanDirForUnused(cleanDir, usedSet, cleanDir)
      }

      return { fileExistenceMap, unusedImages }
    }
  )
}
