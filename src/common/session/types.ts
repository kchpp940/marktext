export const SESSION_FILE_NAME = 'workspace-session.json'
export const SESSION_VERSION = 1

export interface TabSession {
  id: string
  pathname: string | null
  title: string
  isDirty: boolean
  scrollTop: number
  cursor: { line: number; column: number } | null
  draftContent: string | null
  missingReason: 'deleted' | 'moved' | null
}

export interface WindowSession {
  id: string
  rootDirectory: string | null
  activeTabId: string | null
  tabs: TabSession[]
  bounds: { x: number; y: number; width: number; height: number } | null
  isMaximized: boolean
}

export interface SessionState {
  version: number
  lastSaveTimestamp: number
  activeWindowId: string | null
  recentDocuments: string[]
  windows: WindowSession[]
}

export const createEmptySession = (): SessionState => ({
  version: SESSION_VERSION,
  lastSaveTimestamp: 0,
  activeWindowId: null,
  recentDocuments: [],
  windows: []
})

export const createEmptyWindow = (id: string): WindowSession => ({
  id,
  rootDirectory: null,
  activeTabId: null,
  tabs: [],
  bounds: null,
  isMaximized: false
})

export const createEmptyTab = (id: string): TabSession => ({
  id,
  pathname: null,
  title: '',
  isDirty: false,
  scrollTop: 0,
  cursor: null,
  draftContent: null,
  missingReason: null
})
