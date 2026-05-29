import type { MenuItemConstructorOptions } from 'electron'
import type { KeybindingRegistry, CommandDefinition } from 'common/keybinding'
import { isOsx } from '../config'
import diagnostics from '../diagnostics'

export const buildMenuTemplate = (
  registry: KeybindingRegistry,
  executeCommand: (commandId: string) => void
): MenuItemConstructorOptions[] => {
  const commands = registry.getAllCommandDefinitions()
  const commandMap = new Map(commands.map(cmd => [cmd.id, cmd]))

  const getMenuItem = (
    commandId: string,
    options?: Partial<MenuItemConstructorOptions>
  ): MenuItemConstructorOptions | null => {
    const cmd = commandMap.get(commandId)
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

  const template: MenuItemConstructorOptions[] = []

  if (isOsx) {
    template.push({
      label: 'MarkText',
      submenu: [
        { role: 'about' },
        { type: 'separator' },
        getMenuItem('settings.open') as MenuItemConstructorOptions,
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        getMenuItem('file.quit') as MenuItemConstructorOptions
      ]
    })
  }

  template.push({
    label: 'File',
    submenu: [
      getMenuItem('file.new-window') as MenuItemConstructorOptions,
      getMenuItem('file.new-tab') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('file.open') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('file.save') as MenuItemConstructorOptions,
      getMenuItem('file.save-as') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('file.close-tab') as MenuItemConstructorOptions,
      getMenuItem('file.close-window') as MenuItemConstructorOptions,
      ...(!isOsx ? [{ type: 'separator' }, getMenuItem('file.quit') as MenuItemConstructorOptions] : [])
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'Edit',
    submenu: [
      getMenuItem('edit.undo') as MenuItemConstructorOptions,
      getMenuItem('edit.redo') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('edit.cut') as MenuItemConstructorOptions,
      getMenuItem('edit.copy') as MenuItemConstructorOptions,
      getMenuItem('edit.paste') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('edit.select-all') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('edit.find') as MenuItemConstructorOptions,
      getMenuItem('edit.replace') as MenuItemConstructorOptions
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'View',
    submenu: [
      getMenuItem('view.toggle-sidebar') as MenuItemConstructorOptions,
      getMenuItem('view.toggle-tabbar') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('view.zoom-in') as MenuItemConstructorOptions,
      getMenuItem('view.zoom-out') as MenuItemConstructorOptions,
      getMenuItem('view.zoom-reset') as MenuItemConstructorOptions,
      { type: 'separator' },
      getMenuItem('view.full-screen') as MenuItemConstructorOptions,
      getMenuItem('view.command-palette') as MenuItemConstructorOptions,
      getMenuItem('view.reload') as MenuItemConstructorOptions
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'Window',
    submenu: [
      getMenuItem('window.minimize') as MenuItemConstructorOptions,
      { role: 'zoom' },
      { role: 'close' },
      { type: 'separator' },
      { role: 'front' }
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  template.push({
    label: 'Developer',
    submenu: [
      getMenuItem('window.toggle-devtools') as MenuItemConstructorOptions,
      { type: 'separator' },
      {
        label: 'Export Diagnostic Package',
        click: async () => {
          await diagnostics.exportPackage()
        }
      },
      {
        label: 'Open Log Directory',
        click: async () => {
          const { shell } = await import('electron')
          await shell.openPath(diagnostics.getLogDirectory())
        }
      }
    ].filter(Boolean) as MenuItemConstructorOptions[]
  })

  if (!isOsx) {
    template.push({
      label: 'Settings',
      submenu: [
        getMenuItem('settings.open') as MenuItemConstructorOptions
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
