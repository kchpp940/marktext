import { ipcMain } from 'electron'
import type { KeybindingRegistry, CommandMetadata, CommandSearchResult } from 'common/keybinding'
import { COMMAND_PALETTE_CHANNELS } from 'common/commands'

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
