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
  'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z',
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

export class KeybindingRegistry extends EventEmitter {
  private _platform: Platform
  private _defaultKeybindings: Map<string, string>
  private _userKeybindings: Map<string, string>
  private _resolvedKeybindings: Map<string, string>
  private _errors: KeybindingValidationError[]
  private _acceleratorToCommand: Map<string, string>

  constructor(platform: Platform = process.platform as Platform) {
    super()
    this._platform = platform
    this._defaultKeybindings = new Map()
    this._userKeybindings = new Map()
    this._resolvedKeybindings = new Map()
    this._acceleratorToCommand = new Map()
    this._errors = []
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
}

export default KeybindingRegistry
