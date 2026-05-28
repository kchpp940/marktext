import type { MenuItemConstructorOptions } from 'electron'
import type { KeybindingRegistry } from 'common/keybinding'
import { isOsx } from '../config'

const getMenuItem = (
  registry: KeybindingRegistry,
  executeCommand: (commandId: string) => void,
  commandId: string,
  options?: Partial<MenuItemConstructorOptions>
): MenuItemConstructorOptions | null => {
  const cmd = registry.getCommandDefinition(commandId)
  if (!cmd) return null

  const accelerator = registry.getAccelerator(commandId)
  const availability = registry.checkCommandAvailability(commandId)

  return {
    id: commandId,
    label: cmd.name,
    accelerator: accelerator && accelerator.length > 0 ? accelerator : undefined,
    enabled: availability.isAvailable,
    click: () => executeCommand(commandId),
    ...options
  }
}

export const buildMenuTemplate = (
  registry: KeybindingRegistry,
  executeCommand: (commandId: string) => void
): MenuItemConstructorOptions[] => {
  const menuItem = (commandId: string, options?: Partial<MenuItemConstructorOptions>) =>
    getMenuItem(registry, executeCommand, commandId, options)

  const template: MenuItemConstructorOptions[] = []

  if (isOsx) {
    template.push({
      label: 'MarkText',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        menuItem('settings.open') as MenuItemConstructorOptions,
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        menuItem('file.quit') as MenuItemConstructorOptions
      ].filter(Boolean) as MenuItemConstructorOptions[]
    })
  }

  template.push({
    label: 'File',
    submenu: [
      menuItem('file.new-window') as MenuItemConstructorOptions,
      menuItem('file.new-tab') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('file.open') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('file.save') as MenuItemConstructorOptions,
      menuItem('file.save-as') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('file.close-tab') as MenuItemConstructorOptions,
      menuItem('file.close-window') as MenuItemConstructorOptions,
      ...(!isOsx ? [{ type: 'separator' }, menuItem('file.quit') as MenuItemConstructorOptions] : [])
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'Edit',
    submenu: [
      menuItem('edit.undo') as MenuItemConstructorOptions,
      menuItem('edit.redo') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('edit.cut') as MenuItemConstructorOptions,
      menuItem('edit.copy') as MenuItemConstructorOptions,
      menuItem('edit.paste') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('edit.select-all') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('edit.find') as MenuItemConstructorOptions,
      menuItem('edit.replace') as MenuItemConstructorOptions
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'View',
    submenu: [
      menuItem('view.toggle-sidebar') as MenuItemConstructorOptions,
      menuItem('view.toggle-tabbar') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('view.zoom-in') as MenuItemConstructorOptions,
      menuItem('view.zoom-out') as MenuItemConstructorOptions,
      menuItem('view.zoom-reset') as MenuItemConstructorOptions,
      { type: 'separator' },
      menuItem('view.full-screen') as MenuItemConstructorOptions,
      menuItem('view.command-palette') as MenuItemConstructorOptions,
      menuItem('view.reload') as MenuItemConstructorOptions
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'Window',
    submenu: [
      menuItem('window.minimize') as MenuItemConstructorOptions,
      { role: 'zoom' },
      { role: 'close' },
      { type: 'separator' },
      { role: 'front' }
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'Developer',
    submenu: [
      menuItem('window.toggle-devtools') as MenuItemConstructorOptions
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  if (!isOsx) {
    template.push({
      label: 'Settings',
      submenu: [
        menuItem('settings.open') as MenuItemConstructorOptions
      ].filter(Boolean) as MenuItemConstructorOptions[]
    })
  }

  template.push({
    label: 'Help',
    submenu: [
      { role: 'reload' },
      { role: 'toggleDevTools' }
    ]
  })

  return template
}

export const dockMenu: MenuItemConstructorOptions[] = [
  { label: 'New Window', click: () => {} }
]

export default buildMenuTemplate
