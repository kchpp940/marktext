import { Menu, type BrowserWindow } from 'electron'
import type { KeybindingRegistry } from 'common/keybinding'
import { buildMenuTemplate } from './templates'
import { isOsx } from '../config'

class MenuManager {
  private _registry: KeybindingRegistry
  private _activeWindowId: number | null = null
  private _menu: Menu | null = null

  constructor(registry: KeybindingRegistry) {
    this._registry = registry
  }

  setActiveWindow(windowId: number | null): void {
    this._activeWindowId = windowId
    this.refreshMenu()
  }

  refreshMenu(): void {
    const executeCommand = async (commandId: string) => {
      try {
        await this._registry.executeCommand(commandId)
      } catch (error) {
        console.error(`Failed to execute command "${commandId}":`, error)
      }
    }

    const template = buildMenuTemplate(this._registry, executeCommand)
    this._menu = Menu.buildFromTemplate(template)

    if (isOsx) {
      Menu.setApplicationMenu(this._menu)
    }
  }

  getMenu(): Menu | null {
    return this._menu
  }

  updateMenuItemState(commandId: string, enabled: boolean): void {
    if (!this._menu) return
    const menuItem = this._menu.getMenuItemById(commandId)
    if (menuItem) {
      menuItem.enabled = enabled
    }
  }

  popup(window: BrowserWindow): void {
    if (!this._menu) {
      this.refreshMenu()
    }
    if (this._menu) {
      this._menu.popup({ window })
    }
  }
}

export default MenuManager
