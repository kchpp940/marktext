import { ipcMain } from 'electron'
import fs from 'fs'
import path from 'path'
import log from 'electron-log'

const IMAGE_EXT_REG = /\.(?:jpeg|jpg|png|gif|svg|webp)(?=\?|$)/i

export const ASSET_PANEL_CHANNELS = {
  CHECK_FILE_EXISTENCE: 'asset-panel:check-file-existence',
  SCAN_DIRECTORY_IMAGES: 'asset-panel:scan-directory-images',
  SCAN_ASSETS: 'asset-panel:scan-assets'
} as const

export const registerAssetPanelIpc = (): void => {
  ipcMain.handle(
    ASSET_PANEL_CHANNELS.CHECK_FILE_EXISTENCE,
    async (_event, filePaths: string[]) => {
      const result: Record<string, boolean> = {}
      for (const filePath of filePaths) {
        const cleanPath = filePath.replace(/^file:\/\/\/?/, '/')
        try {
          result[filePath] = fs.existsSync(cleanPath)
        } catch {
          result[filePath] = false
        }
      }
      return result
    }
  )

  ipcMain.handle(
    ASSET_PANEL_CHANNELS.SCAN_DIRECTORY_IMAGES,
    async (_event, dirPath: string, usedPaths: string[]) => {
      const cleanDir = dirPath.replace(/^file:\/\/\/?/, '/')
      const usedSet = new Set(usedPaths.map((p) => p.replace(/\\/g, '/')))
      const unusedImages: Array<{
        absolutePath: string
        relativePath: string
        category: string
      }> = []

      const scanDir = (currentPath: string) => {
        try {
          const entries = fs.readdirSync(currentPath, { withFileTypes: true })
          for (const entry of entries) {
            const fullPath = path.join(currentPath, entry.name)
            if (entry.isDirectory()) {
              if (!entry.name.startsWith('.') && entry.name !== 'node_modules') {
                scanDir(fullPath)
              }
            } else if (entry.isFile() && IMAGE_EXT_REG.test(entry.name)) {
              const normalizedPath = fullPath.replace(/\\/g, '/')
              if (!usedSet.has(normalizedPath)) {
                let relativePath = path.relative(cleanDir, fullPath).replace(/\\/g, '/')
                if (!relativePath.startsWith('.')) {
                  relativePath = './' + relativePath
                }
                unusedImages.push({
                  absolutePath: normalizedPath,
                  relativePath,
                  category: 'unused'
                })
              }
            }
          }
        } catch {
          // skip unreadable directories
        }
      }

      if (cleanDir) {
        try {
          const stat = fs.statSync(cleanDir)
          if (stat.isDirectory()) {
            scanDir(cleanDir)
          }
        } catch {
          log.warn(`[AssetPanel] Cannot scan directory: ${cleanDir}`)
        }
      }

      return unusedImages
    }
  )

  ipcMain.handle(
    ASSET_PANEL_CHANNELS.SCAN_ASSETS,
    async (_event, filePaths: string[], dirPath: string | null) => {
      const fileExistenceMap: Record<string, boolean> = {}
      for (const filePath of filePaths) {
        const cleanPath = filePath.replace(/^file:\/\/\/?/, '/')
        try {
          fileExistenceMap[filePath] = fs.existsSync(cleanPath)
        } catch {
          fileExistenceMap[filePath] = false
        }
      }

      let unusedImages: Array<{
        absolutePath: string
        relativePath: string
        category: string
      }> = []

      if (dirPath) {
        const usedSet = new Set(filePaths.map((p) => p.replace(/\\/g, '/')))
        const cleanDir = dirPath.replace(/^file:\/\/\/?/, '/')

        const scanDir = (currentPath: string) => {
          try {
            const entries = fs.readdirSync(currentPath, { withFileTypes: true })
            for (const entry of entries) {
              const fullPath = path.join(currentPath, entry.name)
              if (entry.isDirectory()) {
                if (!entry.name.startsWith('.') && entry.name !== 'node_modules') {
                  scanDir(fullPath)
                }
              } else if (entry.isFile() && IMAGE_EXT_REG.test(entry.name)) {
                const normalizedPath = fullPath.replace(/\\/g, '/')
                if (!usedSet.has(normalizedPath)) {
                  let relativePath = path.relative(cleanDir, fullPath).replace(/\\/g, '/')
                  if (!relativePath.startsWith('.')) {
                    relativePath = './' + relativePath
                  }
                  unusedImages.push({
                    absolutePath: normalizedPath,
                    relativePath,
                    category: 'unused'
                  })
                }
              }
            }
          } catch {
            // skip
          }
        }

        try {
          const stat = fs.statSync(cleanDir)
          if (stat.isDirectory()) {
            scanDir(cleanDir)
          }
        } catch {
          log.warn(`[AssetPanel] Cannot scan directory: ${cleanDir}`)
        }
      }

      return { fileExistenceMap, unusedImages }
    }
  )
}
