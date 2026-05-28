export const COMMAND_PALETTE_CHANNELS = {
  GET_ALL_COMMANDS: 'mt::command-palette-get-all-commands',
  SEARCH_COMMANDS: 'mt::command-palette-search',
  EXECUTE_COMMAND: 'mt::command-palette-execute',
  GET_RECENT_COMMANDS: 'mt::command-palette-get-recent',
  TOGGLE: 'mt::toggle-command-palette'
} as const

export type CommandPaletteChannel = typeof COMMAND_PALETTE_CHANNELS[keyof typeof COMMAND_PALETTE_CHANNELS]
