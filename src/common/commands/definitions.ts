import type { CommandDefinition, CommandAvailability } from 'common/keybinding'
import type { BrowserWindow } from 'electron'

export type CommandContext = {
  getActiveWindow: () => BrowserWindow | null
}

export type CommandFactory = (context: CommandContext) => CommandDefinition

const requireWindow = (context: CommandContext): CommandAvailability => {
  const win = context.getActiveWindow()
  if (!win) {
    return { isAvailable: false, reason: 'No active window' }
  }
  return { isAvailable: true }
}

const sendToRenderer = (context: CommandContext, channel: string, ...args: unknown[]): void => {
  const win = context.getActiveWindow()
  if (win) {
    win.webContents.send(channel, ...args)
  }
}

export const createFileCommands = (context: CommandContext): CommandDefinition[] => [
  {
    id: 'file.new-tab',
    name: 'New Tab',
    description: 'Create a new tab',
    category: 'File',
    menuPath: ['File', 'New Tab'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::file-new-tab')
  },
  {
    id: 'file.new-window',
    name: 'New Window',
    description: 'Create a new window',
    category: 'File',
    menuPath: ['File', 'New Window'],
    execute: () => sendToRenderer(context, 'mt::app-create-new-window')
  },
  {
    id: 'file.open',
    name: 'Open...',
    description: 'Open a file',
    category: 'File',
    menuPath: ['File', 'Open...'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::file-open')
  },
  {
    id: 'file.save',
    name: 'Save',
    description: 'Save the current file',
    category: 'File',
    menuPath: ['File', 'Save'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::file-save')
  },
  {
    id: 'file.save-as',
    name: 'Save As...',
    description: 'Save with a new name',
    category: 'File',
    menuPath: ['File', 'Save As...'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::file-save-as')
  },
  {
    id: 'file.close-tab',
    name: 'Close Tab',
    description: 'Close the current tab',
    category: 'File',
    menuPath: ['File', 'Close Tab'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::file-close-tab')
  },
  {
    id: 'file.close-window',
    name: 'Close Window',
    description: 'Close the current window',
    category: 'File',
    menuPath: ['File', 'Close Window'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::file-close-window')
  },
  {
    id: 'file.quit',
    name: 'Quit',
    description: 'Quit the application',
    category: 'File',
    menuPath: ['File', 'Quit'],
    execute: () => {
      const { app } = require('electron')
      app.quit()
    }
  }
]

export const createEditCommands = (context: CommandContext): CommandDefinition[] => [
  {
    id: 'edit.undo',
    name: 'Undo',
    description: 'Undo the last action',
    category: 'Edit',
    menuPath: ['Edit', 'Undo'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-undo')
  },
  {
    id: 'edit.redo',
    name: 'Redo',
    description: 'Redo the last undone action',
    category: 'Edit',
    menuPath: ['Edit', 'Redo'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-redo')
  },
  {
    id: 'edit.cut',
    name: 'Cut',
    description: 'Cut to clipboard',
    category: 'Edit',
    menuPath: ['Edit', 'Cut'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-cut')
  },
  {
    id: 'edit.copy',
    name: 'Copy',
    description: 'Copy to clipboard',
    category: 'Edit',
    menuPath: ['Edit', 'Copy'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-copy')
  },
  {
    id: 'edit.paste',
    name: 'Paste',
    description: 'Paste from clipboard',
    category: 'Edit',
    menuPath: ['Edit', 'Paste'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-paste')
  },
  {
    id: 'edit.select-all',
    name: 'Select All',
    description: 'Select all content',
    category: 'Edit',
    menuPath: ['Edit', 'Select All'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-select-all')
  },
  {
    id: 'edit.find',
    name: 'Find...',
    description: 'Open find dialog',
    category: 'Edit',
    menuPath: ['Edit', 'Find...'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-find')
  },
  {
    id: 'edit.replace',
    name: 'Replace...',
    description: 'Open replace dialog',
    category: 'Edit',
    menuPath: ['Edit', 'Replace...'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::edit-replace')
  }
]

export const createViewCommands = (context: CommandContext): CommandDefinition[] => [
  {
    id: 'view.toggle-sidebar',
    name: 'Toggle Sidebar',
    description: 'Show or hide sidebar',
    category: 'View',
    menuPath: ['View', 'Toggle Sidebar'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::view-toggle-sidebar')
  },
  {
    id: 'view.toggle-tabbar',
    name: 'Toggle Tab Bar',
    description: 'Show or hide tab bar',
    category: 'View',
    menuPath: ['View', 'Toggle Tab Bar'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::view-toggle-tabbar')
  },
  {
    id: 'view.zoom-in',
    name: 'Zoom In',
    description: 'Increase zoom level',
    category: 'View',
    menuPath: ['View', 'Zoom In'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::view-zoom-in')
  },
  {
    id: 'view.zoom-out',
    name: 'Zoom Out',
    description: 'Decrease zoom level',
    category: 'View',
    menuPath: ['View', 'Zoom Out'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::view-zoom-out')
  },
  {
    id: 'view.zoom-reset',
    name: 'Actual Size',
    description: 'Reset zoom to default',
    category: 'View',
    menuPath: ['View', 'Actual Size'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::view-zoom-reset')
  },
  {
    id: 'view.full-screen',
    name: 'Toggle Full Screen',
    description: 'Enter or exit full screen',
    category: 'View',
    menuPath: ['View', 'Toggle Full Screen'],
    isAvailable: () => requireWindow(context),
    execute: () => {
      const win = context.getActiveWindow()
      if (win) {
        win.setFullScreen(!win.isFullScreen())
      }
    }
  },
  {
    id: 'view.command-palette',
    name: 'Command Palette',
    description: 'Open command palette',
    category: 'View',
    menuPath: ['View', 'Command Palette'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::toggle-command-palette')
  },
  {
    id: 'view.reload',
    name: 'Reload',
    description: 'Reload the window',
    category: 'View',
    menuPath: ['View', 'Reload'],
    isAvailable: () => requireWindow(context),
    execute: () => {
      const win = context.getActiveWindow()
      if (win) {
        win.webContents.reload()
      }
    }
  }
]

export const createWindowCommands = (context: CommandContext): CommandDefinition[] => [
  {
    id: 'window.minimize',
    name: 'Minimize',
    description: 'Minimize the window',
    category: 'Window',
    menuPath: ['Window', 'Minimize'],
    isAvailable: () => requireWindow(context),
    execute: () => {
      const win = context.getActiveWindow()
      if (win) {
        win.minimize()
      }
    }
  },
  {
    id: 'window.toggle-devtools',
    name: 'Toggle Developer Tools',
    description: 'Show or hide devtools',
    category: 'Developer',
    menuPath: ['Developer', 'Toggle Developer Tools'],
    isAvailable: () => requireWindow(context),
    execute: () => {
      const win = context.getActiveWindow()
      if (win) {
        win.webContents.toggleDevTools()
      }
    }
  }
]

export const createSettingsCommands = (context: CommandContext): CommandDefinition[] => [
  {
    id: 'settings.open',
    name: 'Settings',
    description: 'Open settings',
    category: 'Settings',
    menuPath: ['MarkText', 'Preferences...'],
    isAvailable: () => requireWindow(context),
    execute: () => sendToRenderer(context, 'mt::settings-open')
  }
]

export const createAllCommands = (context: CommandContext): CommandDefinition[] => [
  ...createFileCommands(context),
  ...createEditCommands(context),
  ...createViewCommands(context),
  ...createWindowCommands(context),
  ...createSettingsCommands(context)
]

export const getCommandIds = (): string[] => {
  const dummyContext: CommandContext = { getActiveWindow: () => null }
  return createAllCommands(dummyContext).map(cmd => cmd.id)
}

export default createAllCommands
