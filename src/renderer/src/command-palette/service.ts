import type { CommandMetadata, CommandSearchResult } from './types'

const CHANNELS = {
  GET_ALL_COMMANDS: 'mt::command-palette-get-all-commands',
  SEARCH_COMMANDS: 'mt::command-palette-search',
  EXECUTE_COMMAND: 'mt::command-palette-execute',
  GET_RECENT_COMMANDS: 'mt::command-palette-get-recent'
} as const

const hasIpc = typeof window !== 'undefined' && (window as unknown as { ipcRenderer?: unknown }).ipcRenderer

const ipcInvoke = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
  if (!hasIpc) {
    throw new Error('IPC is not available')
  }
  const ipcRenderer = (window as unknown as { ipcRenderer: { invoke: (channel: string, ...args: unknown[]) => Promise<T> } }).ipcRenderer
  return ipcRenderer.invoke(channel, ...args)
}

export const commandPaletteService = {
  async getAllCommands(): Promise<CommandMetadata[]> {
    return ipcInvoke<CommandMetadata[]>(CHANNELS.GET_ALL_COMMANDS)
  },

  async searchCommands(query: string, limit: number = 50): Promise<CommandSearchResult[]> {
    return ipcInvoke<CommandSearchResult[]>(CHANNELS.SEARCH_COMMANDS, query, limit)
  },

  async executeCommand(commandId: string, ...args: unknown[]): Promise<unknown> {
    return ipcInvoke<unknown>(CHANNELS.EXECUTE_COMMAND, commandId, ...args)
  },

  async getRecentCommands(limit: number = 20): Promise<CommandSearchResult[]> {
    return ipcInvoke<CommandSearchResult[]>(CHANNELS.GET_RECENT_COMMANDS, limit)
  }
}

export default commandPaletteService
