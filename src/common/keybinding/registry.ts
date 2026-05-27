import EventEmitter from 'events'

export type Platform = 'darwin' | 'linux' | 'win32'

export interface KeybindingValidationError {
  type: 'invalid_format' | 'duplicate' | 'invalid_combination' | 'empty_binding'
  commandId: string
  message: string
  accelerator?: string
}

export interface KeybindingEntry {
  commandId: string
  accelerator: string
  isUserDefined: boolean
  isEnabled: boolean
}

export interface KeybindingRegistryState {
  platform: Platform
  defaultKeybindings: Map<string, string>
  userKeybindings: Map<string, string>
  resolvedKeybindings: Map<string, string>
  errors: KeybindingValidationError[]
}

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

export interface CommandDefinition {
  id: string
  name: string
  description?: string
  category?: string
  menuPath?: string[]
  icon?: string
  tags?: string[]
  isAvailable?: () => CommandAvailability
  execute?: (...args: unknown[]) => unknown
}

const VALID_MODIFIERS = new Set([
  'Cmd', 'Command', 'CmdOrCtrl', 'CommandOrControl',
  'Ctrl', 'Control',
  'Alt', 'Option',
  'Shift',
  'Meta', 'Super'
])

const VALID_KEYS = new Set([
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M',
  'N', 'O', 'P', 'Q', 'R', 'R', 'S', 'T', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
  'F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12',
  'Plus', '-', '=', '[', ']', '\\', ';', "'", ',', '.', '/', '`',
  'Tab', 'Capslock', 'Space', 'Backspace', 'Delete', 'Enter', 'Return',
  'Esc', 'Escape',
  'PageUp', 'PageDown', 'Home', 'End',
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Up', 'Down', 'Left', 'Right',
  'Insert', 'PrintScreen', 'Pause'
])

const isOsx = process.platform === 'darwin'

const _normalizeAcceleratorForEqual = (accelerator: string): string => {
  return accelerator
    .toLowerCase()
    .replace('commandorcontrol', isOsx ? 'cmd' : 'ctrl')
    .replace('cmdorctrl', isOsx ? 'cmd' : 'ctrl')
    .replace('control', 'ctrl')
    .replace('meta', 'cmd')
    .replace('command', 'cmd')
    .replace('option', 'alt')
}

export const isEqualAccelerator = (a: string, b: string): boolean => {
  a = _normalizeAcceleratorForEqual(a)
  b = _normalizeAcceleratorForEqual(b)
  const i1 = a.indexOf('+')
  const i2 = b.indexOf('+')
  if (i1 === -1 && i2 === -1) {
    return a === b
  } else if (i1 === -1 || i2 === -1) {
    return false
  }

  const partsA = a.split('+')
  const partsB = b.split('+')
  if (partsA.length !== partsB.length) {
    return false
  }

  const intersection = new Set([...partsA, ...partsB])
  return intersection.size === partsB.length
}

const normalizeModifier = (modifier: string, platform: Platform): string => {
  const lower = modifier.toLowerCase()
  if (lower === 'cmd' || lower === 'command') return 'Cmd'
  if (lower === 'ctrl' || lower === 'control') return 'Ctrl'
  if (lower === 'alt' || lower === 'option') return 'Alt'
  if (lower === 'shift') return 'Shift'
  if (lower === 'meta' || lower === 'super') return platform === 'darwin' ? 'Cmd' : 'Ctrl'
  if (lower === 'cmdorctrl' || lower === 'commandorcontrol') {
    return platform === 'darwin' ? 'Cmd' : 'Ctrl'
  }
  return modifier
}

const normalizeKey = (key: string): string => {
  const lower = key.toLowerCase()
  for (const validKey of VALID_KEYS) {
    if (validKey.toLowerCase() === lower) {
      return validKey
    }
  }
  return key
}

const RECENT_COMMANDS_LIMIT = 50
const USAGE_WEIGHT = 0.3
const RECENCY_WEIGHT = 0.7

export class KeybindingRegistry extends EventEmitter {
  private _platform: Platform
  private _defaultKeybindings: Map<string, string>
  private _userKeybindings: Map<string, string>
  private _resolvedKeybindings: Map<string, string>
  private _errors: KeybindingValidationError[]
  private _acceleratorToCommand: Map<string, string>

  private _commandDefinitions: Map<string, CommandDefinition>
  private _usageStats: Map<string, { count: number; lastUsed: number }>

  constructor(platform: Platform = process.platform as Platform) {
    super()
    this._platform = platform
    this._defaultKeybindings = new Map()
    this._userKeybindings = new Map()
    this._resolvedKeybindings = new Map()
    this._acceleratorToCommand = new Map()
    this._errors = []
    this._commandDefinitions = new Map()
    this._usageStats = new Map()
  }

  get platform(): Platform {
    return this._platform
  }

  get defaultKeybindings(): ReadonlyMap<string, string> {
    return this._defaultKeybindings
  }

  get userKeybindings(): ReadonlyMap<string, string> {
    return this._userKeybindings
  }

  get resolvedKeybindings(): ReadonlyMap<string, string> {
    return this._resolvedKeybindings
  }

  get errors(): ReadonlyArray<KeybindingValidationError> {
    return this._errors
  }

  registerCommand(definition: CommandDefinition): void {
    if (this._commandDefinitions.has(definition.id)) {
      throw new Error(`Command with id "${definition.id}" is already registered.`)
    }
    this._commandDefinitions.set(definition.id, definition)
    this.emit('command-registered', definition.id)
  }

  unregisterCommand(commandId: string): void {
    this._commandDefinitions.delete(commandId)
    this._usageStats.delete(commandId)
  }

  hasCommand(commandId: string): boolean {
    return this._commandDefinitions.has(commandId)
  }

  getCommandDefinition(commandId: string): CommandDefinition | undefined {
    return this._commandDefinitions.get(commandId)
  }

  getAllCommandDefinitions(): CommandDefinition[] {
    return Array.from(this._commandDefinitions.values())
  }

  setDefaultKeybindings(bindings: Map<string, string> | Iterable<[string, string]>): void {
    this._defaultKeybindings = new Map(bindings)
    this._resolve()
  }

  setUserKeybindings(bindings: Map<string, string> | Iterable<[string, string]>): boolean {
    this._userKeybindings = new Map(bindings)
    const success = this._resolve()
    if (success) {
      this.emit('keybindings-changed', this._resolvedKeybindings)
    }
    return success
  }

  getAccelerator(commandId: string): string | undefined {
    return this._resolvedKeybindings.get(commandId)
  }

  getCommandId(accelerator: string): string | undefined {
    const normalized = this._normalizeAccelerator(accelerator)
    return this._acceleratorToCommand.get(normalized)
  }

  getEntries(): KeybindingEntry[] {
    const entries: KeybindingEntry[] = []
    for (const [commandId, accelerator] of this._resolvedKeybindings) {
      const isUserDefined = this._userKeybindings.has(commandId)
      entries.push({
        commandId,
        accelerator,
        isUserDefined,
        isEnabled: accelerator.length > 0
      })
    }
    return entries
  }

  getCommandMetadata(commandId: string): CommandMetadata | undefined {
    const definition = this._commandDefinitions.get(commandId)
    if (!definition) return undefined

    const availability = definition.isAvailable ? definition.isAvailable() : { isAvailable: true }
    const stats = this._usageStats.get(commandId)
    const accelerator = this._resolvedKeybindings.get(commandId)

    return {
      id: definition.id,
      name: definition.name,
      description: definition.description,
      category: definition.category,
      menuPath: definition.menuPath,
      icon: definition.icon,
      tags: definition.tags,
      accelerator: accelerator && accelerator.length > 0 ? accelerator : undefined,
      isAvailable: availability.isAvailable,
      disabledReason: availability.reason,
      lastUsed: stats?.lastUsed,
      usageCount: stats?.count || 0
    }
  }

  getAllCommandMetadata(): CommandMetadata[] {
    return Array.from(this._commandDefinitions.keys())
      .map(id => this.getCommandMetadata(id))
      .filter((m): m is CommandMetadata => m !== undefined)
  }

  async executeCommand(commandId: string, ...args: unknown[]): Promise<unknown> {
    const definition = this._commandDefinitions.get(commandId)
    if (!definition) {
      throw new Error(`Command with id "${commandId}" not found.`)
    }

    const availability = definition.isAvailable ? definition.isAvailable() : { isAvailable: true }
    if (!availability.isAvailable) {
      throw new Error(availability.reason || `Command "${definition.name}" is not available.`)
    }

    this._updateUsageStats(commandId)

    this.emit('command-executing', commandId)
    try {
      const result = definition.execute ? await definition.execute(...args) : undefined
      this.emit('command-executed', commandId, result)
      return result
    } catch (error) {
      this.emit('command-error', commandId, error)
      throw error
    }
  }

  checkCommandAvailability(commandId: string): CommandAvailability {
    const definition = this._commandDefinitions.get(commandId)
    if (!definition) {
      return { isAvailable: false, reason: 'Command not found' }
    }
    return definition.isAvailable ? definition.isAvailable() : { isAvailable: true }
  }

  searchCommands(query: string, limit: number = 50): CommandSearchResult[] {
    const normalizedQuery = query.toLowerCase().trim()
    if (!normalizedQuery) {
      return this._getRecentCommands(limit)
    }

    const results: CommandSearchResult[] = []

    for (const commandId of this._commandDefinitions.keys()) {
      const metadata = this.getCommandMetadata(commandId)
      if (!metadata) continue

      const { score, matchFields } = this._calculateMatchScore(metadata, normalizedQuery)
      if (score > 0) {
        const finalScore = score * (1 + this._getUsageBoost(commandId))
        results.push({ metadata, score: finalScore, matchFields })
      }
    }

    results.sort((a, b) => b.score - a.score)
    return results.slice(0, limit)
  }

  getRecentCommands(limit: number = 20): CommandSearchResult[] {
    return this._getRecentCommands(limit)
  }

  validateAccelerator(accelerator: string, excludeCommandId?: string): KeybindingValidationError | null {
    if (!accelerator || accelerator.trim() === '') {
      return null
    }

    const parts = accelerator.split('+').map(p => p.trim())

    if (parts.length === 0) {
      return {
        type: 'invalid_format',
        commandId: excludeCommandId || '',
        message: 'Empty accelerator',
        accelerator
      }
    }

    const keyPart = parts[parts.length - 1]
    const modifierParts = parts.slice(0, -1)

    for (const modifier of modifierParts) {
      const normalized = normalizeModifier(modifier, this._platform)
      if (!VALID_MODIFIERS.has(normalized) && !VALID_MODIFIERS.has(modifier)) {
        return {
          type: 'invalid_format',
          commandId: excludeCommandId || '',
          message: `Invalid modifier: ${modifier}`,
          accelerator
        }
      }
    }

    const normalizedKey = normalizeKey(keyPart)
    if (!VALID_KEYS.has(normalizedKey) && !VALID_KEYS.has(keyPart)) {
      return {
        type: 'invalid_format',
        commandId: excludeCommandId || '',
        message: `Invalid key: ${keyPart}`,
        accelerator
      }
    }

    if (this._isForbiddenCombination(modifierParts, keyPart)) {
      return {
        type: 'invalid_combination',
        commandId: excludeCommandId || '',
        message: 'Forbidden key combination',
        accelerator
      }
    }

    const normalized = this._normalizeAccelerator(accelerator)
    const existingCommand = this._acceleratorToCommand.get(normalized)
    if (existingCommand && existingCommand !== excludeCommandId) {
      return {
        type: 'duplicate',
        commandId: excludeCommandId || '',
        message: `Duplicate accelerator with command: ${existingCommand}`,
        accelerator
      }
    }

    return null
  }

  toJSON(): KeybindingRegistryState {
    return {
      platform: this._platform,
      defaultKeybindings: this._defaultKeybindings,
      userKeybindings: this._userKeybindings,
      resolvedKeybindings: this._resolvedKeybindings,
      errors: this._errors
    }
  }

  private _normalizeAccelerator(accelerator: string): string {
    const parts = accelerator.split('+').map(p => p.trim())
    if (parts.length === 0) return ''

    const key = normalizeKey(parts[parts.length - 1])
    const modifiers = parts
      .slice(0, -1)
      .map(m => normalizeModifier(m, this._platform))
      .sort()

    return [...modifiers, key].join('+')
  }

  private _isForbiddenCombination(modifiers: string[], key: string): boolean {
    const modifierSet = new Set(modifiers.map(m => m.toLowerCase()))

    if (modifierSet.size === 0 && (key.length === 1 || key === 'Space' || key === 'Enter')) {
      return true
    }

    const lowerKey = key.toLowerCase()
    if (modifierSet.has('shift') && modifierSet.size === 1) {
      if (/^[a-z0-9]$/.test(lowerKey)) {
        return true
      }
    }

    return false
  }

  private _resolve(): boolean {
    this._errors = []
    this._resolvedKeybindings = new Map()
    this._acceleratorToCommand = new Map()

    for (const [commandId, accelerator] of this._defaultKeybindings) {
      const userAccelerator = this._userKeybindings.get(commandId)
      const finalAccelerator = userAccelerator !== undefined ? userAccelerator : accelerator

      if (finalAccelerator && finalAccelerator.trim() !== '') {
        const error = this.validateAccelerator(finalAccelerator, commandId)
        if (error) {
          this._errors.push({ ...error, commandId })
          continue
        }

        const normalized = this._normalizeAccelerator(finalAccelerator)
        const existingCommand = this._acceleratorToCommand.get(normalized)

        if (existingCommand) {
          this._errors.push({
            type: 'duplicate',
            commandId,
            message: `Duplicate accelerator: ${finalAccelerator} is already used by ${existingCommand}`,
            accelerator: finalAccelerator
          })
        } else {
          this._resolvedKeybindings.set(commandId, finalAccelerator)
          this._acceleratorToCommand.set(normalized, commandId)
        }
      } else {
        this._resolvedKeybindings.set(commandId, '')
      }
    }

    for (const [commandId, accelerator] of this._userKeybindings) {
      if (!this._defaultKeybindings.has(commandId)) {
        continue
      }

      if (accelerator && accelerator.trim() !== '') {
        const normalized = this._normalizeAccelerator(accelerator)
        const existingCommand = this._acceleratorToCommand.get(normalized)

        if (existingCommand && existingCommand !== commandId) {
          const existingIsUserDefined = this._userKeybindings.has(existingCommand)
          if (!existingIsUserDefined) {
            this._resolvedKeybindings.set(existingCommand, '')
            this._acceleratorToCommand.delete(normalized)
            this._resolvedKeybindings.set(commandId, accelerator)
            this._acceleratorToCommand.set(normalized, commandId)
          }
        }
      }
    }

    return this._errors.filter(e => e.type === 'invalid_format' || e.type === 'invalid_combination').length === 0
  }

  private _updateUsageStats(commandId: string): void {
    const existing = this._usageStats.get(commandId)
    const now = Date.now()

    if (existing) {
      existing.count += 1
      existing.lastUsed = now
    } else {
      this._usageStats.set(commandId, { count: 1, lastUsed: now })
    }

    if (this._usageStats.size > RECENT_COMMANDS_LIMIT * 2) {
      const sorted = Array.from(this._usageStats.entries())
        .sort((a, b) => b[1].lastUsed - a[1].lastUsed)
        .slice(0, RECENT_COMMANDS_LIMIT)
      this._usageStats = new Map(sorted)
    }
  }

  private _getUsageBoost(commandId: string): number {
    const stats = this._usageStats.get(commandId)
    if (!stats) return 0

    const now = Date.now()
    const hoursSinceLastUse = (now - stats.lastUsed) / (1000 * 60 * 60)
    const recencyBoost = Math.max(0, 1 - hoursSinceLastUse / 24)
    const usageBoost = Math.min(1, Math.log10(stats.count + 1))

    return recencyBoost * RECENCY_WEIGHT + usageBoost * USAGE_WEIGHT
  }

  private _calculateMatchScore(
    metadata: CommandMetadata,
    query: string
  ): { score: number; matchFields: string[] } {
    let score = 0
    const matchFields: string[] = []

    if (metadata.name.toLowerCase().includes(query)) {
      const exactMatch = metadata.name.toLowerCase() === query
      score += exactMatch ? 100 : 50
      matchFields.push('name')
    }

    if (metadata.id.toLowerCase().includes(query)) {
      score += 30
      matchFields.push('id')
    }

    if (metadata.description?.toLowerCase().includes(query)) {
      score += 20
      matchFields.push('description')
    }

    if (metadata.menuPath) {
      const menuPathStr = metadata.menuPath.join(' > ').toLowerCase()
      if (menuPathStr.includes(query)) {
        score += 40
        matchFields.push('menuPath')
      }
    }

    if (metadata.accelerator?.toLowerCase().includes(query)) {
      score += 35
      matchFields.push('accelerator')
    }

    if (metadata.tags) {
      for (const tag of metadata.tags) {
        if (tag.toLowerCase().includes(query)) {
          score += 25
          matchFields.push('tags')
          break
        }
      }
    }

    return { score, matchFields }
  }

  private _getRecentCommands(limit: number): CommandSearchResult[] {
    const recent = Array.from(this._usageStats.entries())
      .sort((a, b) => b[1].lastUsed - a[1].lastUsed)
      .slice(0, limit)

    const results: CommandSearchResult[] = []
    for (const [commandId, stats] of recent) {
      const metadata = this.getCommandMetadata(commandId)
      if (metadata) {
        const boost = this._getUsageBoost(commandId)
        results.push({
          metadata,
          score: 50 + boost * 50,
          matchFields: ['recent']
        })
      }
    }

    return results
  }
}

export default KeybindingRegistry
