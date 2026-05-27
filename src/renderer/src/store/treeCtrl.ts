import { getUniqueId } from '../util'
import { PATH_SEPARATOR } from '../config'

// Helper module (NOT a Pinia store): file-tree mutation helpers.

const naturalCompare = (a: string, b: string): number =>
  a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })

interface TreeFolder {
  id?: string
  pathname: string
  name: string
  isCollapsed?: boolean
  isDirectory: true
  isFile: false
  isMarkdown: false
  folders: TreeFolder[]
  files: TreeFile[]
}

interface TreeFile {
  id?: string
  pathname: string
  name: string
  birthTime?: number | Date
  mtimeMs?: number
  isDirectory: false
  isFile: true
  isMarkdown: boolean
}

/**
 * Return the `birthtime` as a numeric ms timestamp, or `NaN` when unavailable.
 * Both `Date` objects and plain numbers are supported because chokidar / fs.stat
 * report `birthtime` as a Date and MarkText stores `birthTime` on tree files.
 */
const birthTimeMs = (v: number | Date | undefined): number => {
  if (v instanceof Date) return v.getTime()
  if (typeof v === 'number' && isFinite(v)) return v
  return NaN
}

/**
 * Detect whether `existing` is the same inode as `incoming`, even when the
 * pathname / name differs only in casing. On case-insensitive filesystems
 * (macOS / Windows) chokidar emits `unlink(old)` + `add(new)` for a case-only
 * rename, and the tree must update in-place rather than leaving the old entry
 * behind and duplicating.
 *
 * We compare by exact pathname first, then fall back to a case-insensitive
 * name match within the same parent directory combined with a matching
 * `birthTime` when available. This is conservative — only files that look
 * like a rename match.
 */
const isSameEntry = (
  existing: TreeFile,
  incoming: { pathname: string; name: string; birthTime?: number | Date }
): boolean => {
  if (existing.pathname === incoming.pathname) return true

  const existingDir = existing.pathname.slice(0, Math.max(0, existing.pathname.length - existing.name.length))
  const incomingDir = incoming.pathname.slice(0, Math.max(0, incoming.pathname.length - incoming.name.length))
  const sameDir = existingDir === incomingDir
  const sameNameCi =
    existing.name.length === incoming.name.length &&
    existing.name.toLowerCase() === incoming.name.toLowerCase()

  if (!sameDir || !sameNameCi) return false

  const a = birthTimeMs(existing.birthTime)
  const b = birthTimeMs(incoming.birthTime)
  if (Number.isFinite(a) && Number.isFinite(b)) {
    return a === b
  }
  // No reliable birth time: be conservative and treat a same-directory,
  // case-insensitive name match as the same entry (case-only rename).
  return true
}

const safeTime = (v: number | undefined): number => (v !== undefined && isFinite(v) ? v : 0)

const makeFileComparator = (sortBy: string, sortOrder: string) =>
  (a: TreeFile, b: TreeFile): number => {
    let result: number
    if (sortBy === 'created') {
      const aTime = a.birthTime instanceof Date ? a.birthTime.getTime() : safeTime(Number(a.birthTime))
      const bTime = b.birthTime instanceof Date ? b.birthTime.getTime() : safeTime(Number(b.birthTime))
      result = aTime - bTime
    } else if (sortBy === 'modified') {
      result = safeTime(a.mtimeMs) - safeTime(b.mtimeMs)
    } else {
      result = naturalCompare(a.name, b.name)
    }
    const ordered = sortOrder === 'desc' ? -result : result
    if (ordered !== 0) return ordered
    // Stable tie-breaker: natural name, then full pathname
    const byName = naturalCompare(a.name, b.name)
    return byName !== 0 ? byName : a.pathname.localeCompare(b.pathname)
  }

/**
 * Return all sub-directories relative to the root directory.
 */
const getSubdirectoriesFromRoot = (rootPath: string, pathname: string): string[] => {
  if (!window.path.isAbsolute(pathname)) {
    throw new Error('Invalid path!')
  }
  const relativePath = window.path.relative(rootPath, pathname)
  return relativePath ? relativePath.split(PATH_SEPARATOR) : []
}

/**
 * Add a new file to the tree list.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const addFile = (tree: TreeFolder, file: any, sortBy: string = 'title', sortOrder: string = 'asc'): void => {
  const { pathname, name } = file
  const dirname = window.path.dirname(pathname)
  const subDirectories = getSubdirectoriesFromRoot(tree.pathname, dirname)

  let currentPath = tree.pathname
  let currentFolder: TreeFolder = tree
  let currentSubFolders: TreeFolder[] = tree.folders
  for (const directoryName of subDirectories) {
    let childFolder = currentSubFolders.find((f) => f.name === directoryName)
    if (!childFolder) {
      childFolder = {
        id: getUniqueId(),
        pathname: `${currentPath}${PATH_SEPARATOR}${directoryName}`,
        name: directoryName,
        isCollapsed: true,
        isDirectory: true,
        isFile: false,
        isMarkdown: false,
        folders: [],
        files: []
      }
      const idx = currentSubFolders.findIndex((f) => naturalCompare(f.name, directoryName) > 0)
      if (idx !== -1) {
        currentSubFolders.splice(idx, 0, childFolder)
      } else {
        currentSubFolders.push(childFolder)
      }
    }

    currentPath = `${currentPath}${PATH_SEPARATOR}${directoryName}`
    currentFolder = childFolder
    currentSubFolders = childFolder.folders
  }

  // Add file to related directory.
  const existing = currentFolder.files.find((f) => isSameEntry(f, file))
  if (existing) {
    // Same entry detected (exact pathname match OR case-only rename).
    // Update the existing entry in-place so the sidebar reflects the current
    // casing / mtime without losing its id or re-ordering unnecessarily.
    existing.name = file.name
    existing.pathname = file.pathname
    if (file.birthTime !== undefined) {
      existing.birthTime = file.birthTime
    }
    if (file.mtimeMs !== undefined) {
      existing.mtimeMs = file.mtimeMs
    }
    if (file.isMarkdown !== undefined) {
      existing.isMarkdown = file.isMarkdown
    }
    // Re-sort only if the existing position could change (i.e. sorting by
    // modified time with an updated mtimeMs).
    if (sortBy === 'modified' && file.mtimeMs !== undefined) {
      const idx = currentFolder.files.findIndex((f) => f === existing)
      if (idx !== -1) {
        currentFolder.files.splice(idx, 1)
        const comparator = makeFileComparator(sortBy, sortOrder)
        const newIdx = currentFolder.files.findIndex((f) => comparator(f, existing) > 0)
        if (newIdx !== -1) {
          currentFolder.files.splice(newIdx, 0, existing)
        } else {
          currentFolder.files.push(existing)
        }
      }
    }
    return
  }

  // Remove file content from object.
  const fileCopy: TreeFile = {
    id: getUniqueId(),
    birthTime: file.birthTime,
    mtimeMs: file.mtimeMs,
    isDirectory: file.isDirectory,
    isFile: file.isFile,
    isMarkdown: file.isMarkdown,
    name: file.name,
    pathname: file.pathname
  }

  const comparator = makeFileComparator(sortBy, sortOrder)
  const idx = currentFolder.files.findIndex((f) => comparator(f, fileCopy) > 0)
  if (idx !== -1) {
    currentFolder.files.splice(idx, 0, fileCopy)
  } else {
    currentFolder.files.push(fileCopy)
  }
}

/**
 * Add a new directory to the tree list.
 */
export const addDirectory = (tree: TreeFolder, dir: { pathname: string }): void => {
  const subDirectories = getSubdirectoriesFromRoot(tree.pathname, dir.pathname)

  let currentPath = tree.pathname
  let currentSubFolders: TreeFolder[] = tree.folders
  for (const directoryName of subDirectories) {
    let childFolder = currentSubFolders.find((f) => f.name === directoryName)
    if (!childFolder) {
      childFolder = {
        id: getUniqueId(),
        pathname: `${currentPath}${PATH_SEPARATOR}${directoryName}`,
        name: directoryName,
        isCollapsed: true,
        isDirectory: true,
        isFile: false,
        isMarkdown: false,
        folders: [],
        files: []
      }
      const idx = currentSubFolders.findIndex((f) => naturalCompare(f.name, directoryName) > 0)
      if (idx !== -1) {
        currentSubFolders.splice(idx, 0, childFolder)
      } else {
        currentSubFolders.push(childFolder)
      }
    }

    currentPath = `${currentPath}${PATH_SEPARATOR}${directoryName}`
    currentSubFolders = childFolder.folders
  }
}

/**
 * Update a file's mtimeMs and re-insert it at the correct sorted position.
 * Called when a file-change event arrives so modified-time sort stays live.
 */
export const updateFileMtime = (
  tree: TreeFolder,
  file: { pathname: string; mtimeMs: number },
  sortBy: string,
  sortOrder: string
): void => {
  const dirname = window.path.dirname(file.pathname)
  const subDirectories = getSubdirectoriesFromRoot(tree.pathname, dirname)

  let currentFolder: TreeFolder = tree
  let currentSubFolders: TreeFolder[] = tree.folders
  for (const directoryName of subDirectories) {
    const childFolder = currentSubFolders.find((f) => f.name === directoryName)
    if (!childFolder) return
    currentFolder = childFolder
    currentSubFolders = childFolder.folders
  }

  const index = currentFolder.files.findIndex((f) => f.pathname === file.pathname)
  if (index === -1) return

  const entry = currentFolder.files[index]
  entry.mtimeMs = file.mtimeMs

  // Re-insert only if sorting by modified time — avoids unnecessary churn otherwise.
  if (sortBy === 'modified') {
    currentFolder.files.splice(index, 1)
    const comparator = makeFileComparator(sortBy, sortOrder)
    const idx = currentFolder.files.findIndex((f) => comparator(f, entry) > 0)
    if (idx !== -1) {
      currentFolder.files.splice(idx, 0, entry)
    } else {
      currentFolder.files.push(entry)
    }
  }
}

/**
 * Re-sort an already-populated tree in place when the sort preference changes.
 */
export const resortTree = (tree: TreeFolder, sortBy: string, sortOrder: string): void => {
  tree.files.sort(makeFileComparator(sortBy, sortOrder))
  tree.folders.sort((a, b) => naturalCompare(a.name, b.name))
  for (const folder of tree.folders) {
    resortTree(folder, sortBy, sortOrder)
  }
}

/**
 * Remove the given file from the tree list.
 */
export const unlinkFile = (tree: TreeFolder, file: { pathname: string }): void => {
  const { pathname } = file
  const dirname = window.path.dirname(pathname)
  const subDirectories = getSubdirectoriesFromRoot(tree.pathname, dirname)

  let currentFolder: TreeFolder = tree
  let currentSubFolders: TreeFolder[] = tree.folders
  for (const directoryName of subDirectories) {
    const childFolder = currentSubFolders.find((f) => f.name === directoryName)
    if (!childFolder) return
    currentFolder = childFolder
    currentSubFolders = childFolder.folders
  }

  const index = currentFolder.files.findIndex((f) => f.pathname === pathname)
  if (index !== -1) {
    currentFolder.files.splice(index, 1)
  }
}

/**
 * Remove the given directory from the tree list.
 */
export const unlinkDirectory = (tree: TreeFolder, dir: { pathname: string }): void => {
  const { pathname } = dir
  const subDirectories = getSubdirectoriesFromRoot(tree.pathname, pathname)

  subDirectories.pop()
  let currentFolder: TreeFolder[] = tree.folders
  for (const directoryName of subDirectories) {
    const childFolder = currentFolder.find((f) => f.name === directoryName)
    if (!childFolder) return
    currentFolder = childFolder.folders
  }

  const index = currentFolder.findIndex((f) => f.pathname === pathname)
  if (index !== -1) {
    currentFolder.splice(index, 1)
  }
}

/**
 * Rename a file in the tree in place (preserves its id / position).
 * Called when the watcher detects an `unlink` + `add` pair that corresponds
 * to a single rename operation (including case-only renames).
 */
export const renameFile = (
  tree: TreeFolder,
  change: { oldPathname: string; pathname: string; name: string; mtimeMs?: number }
): void => {
  const { oldPathname, pathname, name, mtimeMs } = change
  const dirname = window.path.dirname(oldPathname)
  const subDirectories = getSubdirectoriesFromRoot(tree.pathname, dirname)

  let currentFolder: TreeFolder = tree
  let currentSubFolders: TreeFolder[] = tree.folders
  for (const directoryName of subDirectories) {
    const childFolder = currentSubFolders.find((f) => f.name === directoryName)
    if (!childFolder) return
    currentFolder = childFolder
    currentSubFolders = childFolder.folders
  }

  // Locate by oldPathname first (exact match), then fall back to case-insensitive
  // match for case-only renames where oldPathname may already differ in casing.
  const index = currentFolder.files.findIndex((f) =>
    f.pathname === oldPathname ||
    (f.pathname.toLowerCase() === oldPathname.toLowerCase())
  )
  if (index === -1) return

  const entry = currentFolder.files[index]
  entry.pathname = pathname
  entry.name = name
  if (mtimeMs !== undefined) {
    entry.mtimeMs = mtimeMs
  }
}
