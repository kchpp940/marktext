import type { CommandMetadata, CommandSearchResult } from './types'
import { COMMAND_PALETTE_CHANNELS } from 'common/commands'

type IpcRendererLike = {
  invoke: (channel: string, ...args: unknown[]) => Promise<unknown>
  on: (channel: string, callback: (...args: unknown[]) => void) => { removeListener: () => void }
}

const getIpcRenderer = (): IpcRendererLike | null => {
  if (typeof window === 'undefined') return null
  return (window as unknown as { ipcRenderer?: IpcRendererLike }).ipcRenderer ?? null
}

const ipcInvoke = async <T>(channel: string, ...args: unknown[]): Promise<T> => {
  const ipcRenderer = getIpcRenderer()
  if (!ipcRenderer) {
    throw new Error('IPC is not available')
  }
  return ipcRenderer.invoke(channel, ...args) as Promise<T>
}

export const commandPaletteService = {
  async getAllCommands(): Promise<CommandMetadata[]> {
    return ipcInvoke<CommandMetadata[]>(COMMAND_PALETTE_CHANNELS.GET_ALL_COMMANDS)
  },

  async searchCommands(query: string, limit: number = 50): Promise<CommandSearchResult[]> {
    return ipcInvoke<CommandSearchResult[]>(COMMAND_PALETTE_CHANNELS.SEARCH_COMMANDS, query, limit)
  },

  async executeCommand(commandId: string, ...args: unknown[]): Promise<unknown> {
    return ipcInvoke<unknown>(COMMAND_PALETTE_CHANNELS.EXECUTE_COMMAND, commandId, ...args)
  },

  async getRecentCommands(limit: number = 20): Promise<CommandSearchResult[]> {
    return ipcInvoke<CommandSearchResult[]>(COMMAND_PALETTE_CHANNELS.GET_RECENT_COMMANDS, limit)
  },

  onToggle(callback: () => void): () => void {
    const ipcRenderer = getIpcRenderer()
    if (!ipcRenderer) return () => {}

    const handler = () => callback()
    const listener = ipcRenderer.on(COMMAND_PALETTE_CHANNELS.TOGGLE, handler)
    return () => {
      if (listener && typeof listener.removeListener === 'function') {
        listener.removeListener()
      }
    }
  }
}

export default commandPaletteService
