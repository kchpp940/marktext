import { shell, type BrowserWindow } from 'electron'
import fs from 'fs'
import fsPromises from 'fs/promises'
import path from 'path'
import log from 'electron-log'
import { electronLocalshortcut, isValidElectronAccelerator } from '@hfelix/electron-localshortcut'
import { isFile2 } from 'common/filesystem'
import { KeybindingRegistry, isEqualAccelerator, type CommandDefinition } from 'common/keybinding'
import { isLinux, isOsx } from '../config'
import { getKeyboardInfo, keyboardLayoutMonitor, type KeyboardInfo } from '../keyboard'
import keybindingsDarwin from './keybindingsDarwin'
import keybindingsLinux from './keybindingsLinux'
import keybindingsWindows from './keybindingsWindows'

type AppEnvironment = any

type ShortcutCallback = (win: BrowserWindow) => void

const KEYBINDINGS_CHANGED_EVENT = 'keybindings-changed'

class Keybindings {
  configPath: string
  userKeybindings: Map<string, string>
  keys: Map<string, string>
  private _registry: KeybindingRegistry
  private _callbacks: Map<string, Array<(keys: Map<string, string>) => void>> = new Map()
  private _activeWindow: BrowserWindow | null = null

  constructor(appEnvironment: AppEnvironment) {
    const { userDataPath } = appEnvironment.paths
    this.configPath = path.join(userDataPath, 'keybindings.json')

    this._registry = new KeybindingRegistry()

    this._registry.setDefaultKeybindings(this.getDefaultKeybindings())

    this._registerCommandsFromKeybindings()

    this.userKeybindings = new Map()
    this.keys = new Map(this._registry.resolvedKeybindings)

    this._prepareKeyMapper()

    if (appEnvironment.isDevMode) {
      for (const [id, accelerator] of this.keys) {
        if (!this._registry.hasCommand(id)) {
          console.error(
            `[DEBUG] Command with id="${id}" isn't available for accelerator="${accelerator}".`
          )
        }
      }
    }

    this._loadLocalKeybindings()

    this._registry.on(KEYBINDINGS_CHANGED_EVENT, (keys: Map<string, string>) => {
      this.keys = new Map(keys)
      this.emit(KEYBINDINGS_CHANGED_EVENT, this.keys)
    })
  }

  get registry(): KeybindingRegistry {
    return this._registry
  }

  private _registerCommandsFromKeybindings(): void {
    const defaultKeybindings = this.getDefaultKeybindings()
    const getActiveWindow = () => this._activeWindow

    const commandMeta: Record<string, Partial<CommandDefinition>> = {
      'file.new-tab': {
        name: 'New Tab',
        description: 'Create a new tab',
        category: 'File',
        menuPath: ['File', 'New Tab'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::file-new-tab')
        }
      },
      'file.new-window': {
        name: 'New Window',
        description: 'Create a new window',
        category: 'File',
        menuPath: ['File', 'New Window'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::app-create-new-window')
        }
      },
      'file.open': {
        name: 'Open File',
        description: 'Open a file',
        category: 'File',
        menuPath: ['File', 'Open...'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::file-open')
        }
      },
      'file.save': {
        name: 'Save',
        description: 'Save the current file',
        category: 'File',
        menuPath: ['File', 'Save'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::file-save')
        }
      },
      'file.save-as': {
        name: 'Save As',
        description: 'Save with a new name',
        category: 'File',
        menuPath: ['File', 'Save As...'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::file-save-as')
        }
      },
      'file.close-tab': {
        name: 'Close Tab',
        description: 'Close the current tab',
        category: 'File',
        menuPath: ['File', 'Close Tab'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::file-close-tab')
        }
      },
      'file.close-window': {
        name: 'Close Window',
        description: 'Close the current window',
        category: 'File',
        menuPath: ['File', 'Close Window'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::file-close-window')
        }
      },
      'file.quit': {
        name: 'Quit',
        description: 'Quit the application',
        category: 'File',
        menuPath: ['File', 'Quit'],
        execute: () => {
          const { app } = require('electron')
          app.quit()
        }
      },
      'edit.undo': {
        name: 'Undo',
        description: 'Undo the last action',
        category: 'Edit',
        menuPath: ['Edit', 'Undo'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-undo')
        }
      },
      'edit.redo': {
        name: 'Redo',
        description: 'Redo the last undone action',
        category: 'Edit',
        menuPath: ['Edit', 'Redo'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-redo')
        }
      },
      'edit.cut': {
        name: 'Cut',
        description: 'Cut to clipboard',
        category: 'Edit',
        menuPath: ['Edit', 'Cut'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-cut')
        }
      },
      'edit.copy': {
        name: 'Copy',
        description: 'Copy to clipboard',
        category: 'Edit',
        menuPath: ['Edit', 'Copy'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-copy')
        }
      },
      'edit.paste': {
        name: 'Paste',
        description: 'Paste from clipboard',
        category: 'Edit',
        menuPath: ['Edit', 'Paste'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-paste')
        }
      },
      'edit.select-all': {
        name: 'Select All',
        description: 'Select all content',
        category: 'Edit',
        menuPath: ['Edit', 'Select All'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-select-all')
        }
      },
      'edit.find': {
        name: 'Find',
        description: 'Open find dialog',
        category: 'Edit',
        menuPath: ['Edit', 'Find...'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-find')
        }
      },
      'edit.replace': {
        name: 'Replace',
        description: 'Open replace dialog',
        category: 'Edit',
        menuPath: ['Edit', 'Replace...'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::edit-replace')
        }
      },
      'view.toggle-sidebar': {
        name: 'Toggle Sidebar',
        description: 'Show or hide sidebar',
        category: 'View',
        menuPath: ['View', 'Toggle Sidebar'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::view-toggle-sidebar')
        }
      },
      'view.toggle-tabbar': {
        name: 'Toggle Tab Bar',
        description: 'Show or hide tab bar',
        category: 'View',
        menuPath: ['View', 'Toggle Tab Bar'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::view-toggle-tabbar')
        }
      },
      'view.zoom-in': {
        name: 'Zoom In',
        description: 'Increase zoom level',
        category: 'View',
        menuPath: ['View', 'Zoom In'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::view-zoom-in')
        }
      },
      'view.zoom-out': {
        name: 'Zoom Out',
        description: 'Decrease zoom level',
        category: 'View',
        menuPath: ['View', 'Zoom Out'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::view-zoom-out')
        }
      },
      'view.zoom-reset': {
        name: 'Reset Zoom',
        description: 'Reset zoom to default',
        category: 'View',
        menuPath: ['View', 'Actual Size'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::view-zoom-reset')
        }
      },
      'view.full-screen': {
        name: 'Toggle Full Screen',
        description: 'Enter or exit full screen',
        category: 'View',
        menuPath: ['View', 'Toggle Full Screen'],
        execute: () => {
          const win = getActiveWindow()
          if (win) {
            win.setFullScreen(!win.isFullScreen())
          }
        }
      },
      'view.command-palette': {
        name: 'Command Palette',
        description: 'Open command palette',
        category: 'View',
        menuPath: ['View', 'Command Palette'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::toggle-command-palette')
        }
      },
      'view.reload': {
        name: 'Reload',
        description: 'Reload the window',
        category: 'View',
        menuPath: ['View', 'Reload'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.reload()
        }
      },
      'window.minimize': {
        name: 'Minimize',
        description: 'Minimize the window',
        category: 'Window',
        menuPath: ['Window', 'Minimize'],
        execute: () => {
          const win = getActiveWindow()
          win?.minimize()
        }
      },
      'window.toggle-devtools': {
        name: 'Toggle Developer Tools',
        description: 'Show or hide devtools',
        category: 'Developer',
        menuPath: ['Developer', 'Toggle Developer Tools'],
        execute: () => {
          const win = getActiveWindow()
          if (win) {
            win.webContents.toggleDevTools()
          }
        }
      },
      'settings.open': {
        name: 'Settings',
        description: 'Open settings',
        category: 'Settings',
        menuPath: ['MarkText', 'Preferences...'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::settings-open')
        }
      },
      'file.export-pdf': {
        name: 'Export as PDF',
        description: 'Export current document as PDF using active preset',
        category: 'File',
        menuPath: ['File', 'Export', 'PDF'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::export-pdf')
        }
      },
      'file.export-html': {
        name: 'Export as HTML',
        description: 'Export current document as HTML using active preset',
        category: 'File',
        menuPath: ['File', 'Export', 'HTML'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::export-html')
        }
      },
      'file.export-preset-manager': {
        name: 'Export Preset Manager',
        description: 'Open export preset manager in settings',
        category: 'File',
        menuPath: ['File', 'Export', 'Manage Presets...'],
        execute: () => {
          const win = getActiveWindow()
          win?.webContents.send('mt::export-preset-manager')
        }
      }
    }

    const requireWindow = () => {
      const win = getActiveWindow()
      if (!win) {
        return { isAvailable: false, reason: 'No active window' }
      }
      return { isAvailable: true }
    }

    for (const [commandId] of defaultKeybindings) {
      const meta = commandMeta[commandId]
      if (meta) {
        const definition: CommandDefinition = {
          id: commandId,
          name: meta.name || commandId,
          description: meta.description,
          category: meta.category,
          menuPath: meta.menuPath,
          tags: meta.tags,
          isAvailable: meta.execute && commandId !== 'file.quit' && commandId !== 'file.new-window'
            ? requireWindow
            : undefined,
          execute: meta.execute
        }
        try {
          this._registry.registerCommand(definition)
        } catch (error) {
          console.warn(`Failed to register command "${commandId}":`, error)
        }
      }
    }
  }

  setActiveWindow(win: BrowserWindow | null): void {
    this._activeWindow = win
  }

  on(event: string, callback: (keys: Map<string, string>) => void): void {
    if (!this._callbacks.has(event)) {
      this._callbacks.set(event, [])
    }
    this._callbacks.get(event)!.push(callback)
  }

  private emit(event: string, data: Map<string, string>): void {
    const callbacks = this._callbacks.get(event)
    if (callbacks) {
      callbacks.forEach(cb => cb(data))
    }
  }

  onKeybindingsChanged(callback: (keys: Map<string, string>) => void): void {
    this.on(KEYBINDINGS_CHANGED_EVENT, callback)
  }

  registerAccelerator(win: BrowserWindow, accelerator: string, callback: ShortcutCallback): void {
    if (!win || !accelerator || !callback) {
      throw new Error(`addKeyHandler: invalid arguments (accelerator="${accelerator}").`)
    }

    electronLocalshortcut.register(win, accelerator, () => {
      callback(win)
      return true
    })
  }

  unregisterAccelerator(win: BrowserWindow, accelerator: string): void {
    electronLocalshortcut.unregister(win, accelerator)
  }

  unregisterEditorKeyHandlers(win: BrowserWindow): void {
    electronLocalshortcut.unregisterAll(win)
  }

  registerEditorKeyHandlers(win: BrowserWindow): void {
    for (const [id, accelerator] of this.keys) {
      if (accelerator && accelerator.length > 1) {
        this.registerAccelerator(win, accelerator, async () => {
          try {
            await this._registry.executeCommand(id)
          } catch (error) {
            console.error(`Failed to execute command "${id}":`, error)
          }
        })
      }
    }
  }

  openConfigInFileManager(): void {
    const { configPath } = this
    if (!isFile2(configPath)) {
      fs.writeFileSync(configPath, '{\n\n\n}\n', 'utf-8')
    }
    shell.openPath(configPath).catch((err: unknown) => console.error(err))
  }

  getDefaultKeybindings(): Map<string, string> {
    if (isOsx) {
      return keybindingsDarwin
    } else if (isLinux) {
      return keybindingsLinux
    }
    return keybindingsWindows
  }

  getUserKeybindings(): Map<string, string> {
    return new Map(this.userKeybindings)
  }

  async setUserKeybindings(
    userKeybindings: Map<string, string> | Iterable<readonly [string, string]>
  ): Promise<boolean> {
    const saved = await this._saveUserKeybindings(new Map(userKeybindings))
    if (saved) {
      this.userKeybindings = new Map(userKeybindings)
      this._registry.setUserKeybindings(userKeybindings)
    }
    return saved
  }

  _prepareKeyMapper(): void {
    const { layout, keymap } = getKeyboardInfo()
    electronLocalshortcut.setKeyboardLayout(layout, keymap)

    keyboardLayoutMonitor.addListener(({ layout, keymap }: KeyboardInfo) => {
      const globalDebug = (globalThis as typeof globalThis & { MARKTEXT_DEBUG?: boolean })
        .MARKTEXT_DEBUG
      if (globalDebug && process.env.MARKTEXT_DEBUG_KEYBOARD) {
        console.log('[DEBUG] Keyboard layout changed:\n', layout)
      }
      electronLocalshortcut.setKeyboardLayout(layout, keymap)
    })
  }

  async _saveUserKeybindings(userKeybindings: Map<string, string>): Promise<boolean> {
    const { configPath } = this
    try {
      const userKeybindingJson = JSON.stringify(Object.fromEntries(userKeybindings), null, 2)
      await fsPromises.writeFile(configPath, userKeybindingJson, 'utf8')
      return true
    } catch {
      return false
    }
  }

  _loadLocalKeybindings(): void {
    const safeMode = (globalThis as typeof globalThis & { MARKTEXT_SAFE_MODE?: boolean })
      .MARKTEXT_SAFE_MODE
    if (safeMode || !isFile2(this.configPath)) {
      return
    }

    const rawUserKeybindings = this._loadUserKeybindingsFromDisk()
    if (!rawUserKeybindings) {
      log.warn('Invalid keybinding configuration: failed to load or parse file.')
      return
    }

    const userAccelerators: Map<string, string> = new Map()
    for (const key in rawUserKeybindings) {
      if (this._registry.defaultKeybindings.has(key)) {
        const value = rawUserKeybindings[key]
        if (typeof value === 'string') {
          if (value.length === 0) {
            userAccelerators.set(key, '')
          } else if (isValidElectronAccelerator(value)) {
            const error = this._registry.validateAccelerator(value, key)
            if (!error) {
              userAccelerators.set(key, value)
            } else {
              console.error(`[WARNING] ${error.message}`)
            }
          } else {
            console.error(`[WARNING] "${value}" is not a valid accelerator.`)
          }
        }
      }
    }

    for (const [keyA, valueA] of userAccelerators) {
      for (const [keyB, valueB] of userAccelerators) {
        if (valueA !== '' && keyA !== keyB && isEqualAccelerator(valueA, valueB)) {
          const err = `Invalid keybindings.json configuration: Duplicate value for "${keyA}" and "${keyB}"!`
          console.log(err)
          log.error(err)
          return
        }
      }
    }

    if (userAccelerators.size === 0) {
      return
    }

    this.userKeybindings = userAccelerators
    this._registry.setUserKeybindings(userAccelerators)
  }

  _loadUserKeybindingsFromDisk(): Record<string, unknown> | null {
    try {
      const obj = JSON.parse(fs.readFileSync(this.configPath, 'utf8'))
      if (typeof obj !== 'object') {
        return null
      }
      return obj
    } catch {
      return null
    }
  }
}

export default Keybindings
