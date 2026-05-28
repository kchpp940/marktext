export interface PathInfo {
  isDir: boolean
  path: string
}

export interface CliArgs {
  _: string[]
  [flag: string]: unknown
}

export interface StartupPreferences {
  startUpAction: 'restoreAll' | 'folder' | 'openLastFolder' | 'blank'
  defaultDirectoryToOpen?: string
  lastOpenedFolder?: string
}

export interface OpenPathPreferences {
  openFilesInNewWindow?: boolean
  openFolderInNewWindow?: boolean
}

export interface DirectoryOpenPlan {
  rootDirectory: string | null
  fileList: string[]
}

export interface WindowAssignment {
  windowId: number | null
  fileList: string[]
}

export interface WindowOpenResult {
  assignments: WindowAssignment[]
  directoriesToOpen: DirectoryOpenPlan[]
  filesToOpen: string[]
}

export interface BufferStoreInfo {
  id: string
  filePath: string | null
}

export interface RestoreWindowPlan {
  type: 'buffer' | 'session' | 'blank'
  rootDirectory: string | null
  fileList: string[]
  bufferStoreInfo?: BufferStoreInfo
  windowBounds?: { x: number; y: number; width: number; height: number } | null
  isMaximized?: boolean
  activeTabId?: string | null
}

export interface RestoreResult {
  windows: RestoreWindowPlan[]
  hasRestorableState: boolean
  shouldClearBuffers: boolean
}

export interface SessionRestoreSource {
  getAll: () => Record<string, BufferStoreInfo>
  clearBufferStoresWithAllSaved: () => void
}

export interface SessionSource {
  load: () => Promise<{
    windows: Array<{
      id: string
      rootDirectory: string | null
      activeTabId: string | null
      tabs: Array<{ pathname: string | null; id: string }>
      bounds: { x: number; y: number; width: number; height: number } | null
      isMaximized: boolean
    }>
    recentDocuments: string[]
  }>
  addRecentDocument: (pathname: string) => void
  getState: () => { recentDocuments: string[] }
}

export interface LaunchDecision {
  type: 'cli' | 'restore' | 'folder' | 'lastFolder' | 'blank'
  paths: PathInfo[]
  isRestorePathway: boolean
  restorePlan?: RestoreResult
}
