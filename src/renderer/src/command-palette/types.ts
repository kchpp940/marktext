export interface CommandAvailability {
  isAvailable: boolean
  reason?: string
}

export interface CommandMetadata {
  id: string
  name: string
  description?: string
  category?: string
  menuPath?: string[]
  icon?: string
  tags?: string[]
  accelerator?: string
  isAvailable: boolean
  disabledReason?: string
  lastUsed?: number
  usageCount: number
}

export interface CommandSearchResult {
  metadata: CommandMetadata
  score: number
  matchFields: string[]
}
