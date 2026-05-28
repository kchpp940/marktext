import fs from 'fs'
import path from 'path'
import log from 'electron-log'
import {
  toUnixPath,
  hasImageExtension,
  cleanFilePrefix
} from 'common/pathUtils'

export interface PathComplementResult {
  label: string
  detail: string
  type: 'file' | 'directory'
}

interface WatcherEntry {
  watcher: fs.FSWatcher
  cache: PathComplementResult[]
  lastUpdate: number
}

export const watchers = new Map<string, WatcherEntry>()

const CACHE_TTL = 5000

const readDirectory = (dirPath: string): PathComplementResult[] => {
  const cleanPath = cleanFilePrefix(dirPath)
  const results: PathComplementResult[] = []

  try {
    const entries = fs.readdirSync(cleanPath, { withFileTypes: true })
    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue
      if (entry.isDirectory()) {
        results.push({
          label: entry.name + '/',
          detail: toUnixPath(path.join(cleanPath, entry.name)),
          type: 'directory'
        })
      } else if (entry.isFile() && hasImageExtension(entry.name)) {
        results.push({
          label: entry.name,
          detail: toUnixPath(path.join(cleanPath, entry.name)),
          type: 'file'
        })
      }
    }
  } catch (err) {
    log.warn(`[imagePathAutoComplement] Failed to read directory ${cleanPath}:`, err)
  }

  return results.sort((a, b) => {
    if (a.type !== b.type) {
      return a.type === 'directory' ? -1 : 1
    }
    return a.label.localeCompare(b.label)
  })
}

export const getPathCompletions = (
  dirPath: string,
  prefix: string = ''
): PathComplementResult[] => {
  const cleanPath = cleanFilePrefix(dirPath)
  const normalizedPrefix = toUnixPath(prefix).toLowerCase()

  let entry = watchers.get(cleanPath)
  const now = Date.now()

  if (!entry || now - entry.lastUpdate > CACHE_TTL) {
    const cache = readDirectory(cleanPath)

    if (entry) {
      entry.cache = cache
      entry.lastUpdate = now
    } else {
      try {
        const watcher = fs.watch(cleanPath, () => {
          const e = watchers.get(cleanPath)
          if (e) {
            e.cache = readDirectory(cleanPath)
            e.lastUpdate = Date.now()
          }
        })

        entry = {
          watcher,
          cache,
          lastUpdate: now
        }
        watchers.set(cleanPath, entry)
      } catch (err) {
        log.warn(`[imagePathAutoComplement] Failed to watch directory ${cleanPath}:`, err)
        return cache.filter((item) =>
          item.label.toLowerCase().startsWith(normalizedPrefix)
        )
      }
    }
  }

  if (!normalizedPrefix) {
    return entry.cache
  }

  return entry.cache.filter((item) =>
    item.label.toLowerCase().startsWith(normalizedPrefix)
  )
}

export const closeWatcher = (dirPath: string): void => {
  const cleanPath = cleanFilePrefix(dirPath)
  const entry = watchers.get(cleanPath)
  if (entry) {
    entry.watcher.close()
    watchers.delete(cleanPath)
  }
}
