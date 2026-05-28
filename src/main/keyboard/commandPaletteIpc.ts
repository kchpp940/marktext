import { ipcMain, type BrowserWindow } from 'electron'
import type { KeybindingRegistry, CommandMetadata, CommandSearchResult } from 'common/keybinding'

const COMMAND_PALETTE_CHANNELS = {
  GET_ALL_COMMANDS: 'mt::command-palette-get-all-commands',
  SEARCH_COMMANDS: 'mt::command-palette-search',
  EXECUTE_COMMAND: 'mt::command-palette-execute',
  GET_RECENT_COMMANDS: 'mt::command-palette-get-recent',
  TOGGLE: 'mt::toggle-command-palette'
} as const

export const registerCommandPaletteIpc = (registry: KeybindingRegistry): void => {
  ipcMain.handle(COMMAND_PALETTE_CHANNELS.GET_ALL_COMMANDS, (): CommandMetadata[] => {
    return registry.getAllCommandMetadata()
  })

  ipcMain.handle(
    COMMAND_PALETTE_CHANNELS.SEARCH_COMMANDS,
    (_event, query: string, limit: number = 50): CommandSearchResult[] => {
      return registry.searchCommands(query, limit)
    }
  )

  ipcMain.handle(
    COMMAND_PALETTE_CHANNELS.EXECUTE_COMMAND,
    async (_event, commandId: string, ...args: unknown[]): Promise<unknown> => {
      return registry.executeCommand(commandId, ...args)
    }
  )

  ipcMain.handle(
    COMMAND_PALETTE_CHANNELS.GET_RECENT_COMMANDS,
    (_event, limit: number = 20): CommandSearchResult[] => {
      return registry.getRecentCommands(limit)
    }
  )
}

export default registerCommandPaletteIpc
