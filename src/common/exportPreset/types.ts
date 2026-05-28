export interface ExportPreset {
  id: string
  name: string
  isDefault: boolean
  createdAt: number
  updatedAt: number

  exportType: 'pdf' | 'html'

  theme: 'light' | 'dark'

  codeHighlightStyle: string

  embedImages: boolean

  renderMermaid: boolean
  mermaidTheme: 'default' | 'dark' | 'forest' | 'neutral'

  renderKatex: boolean

  pageMargin: {
    top: number
    right: number
    bottom: number
    left: number
  }

  headerFooterEnabled: boolean
  headerText: string
  footerText: string
  headerFooterStyled: boolean

  fileNamePattern: string

  printOptimization: boolean

  extraCss: string
}

export interface ExportPresetState {
  presets: ExportPreset[]
  activePresetId: string | null
}

export const DEFAULT_CODE_HIGHLIGHT_STYLES = [
  'prism',
  'prism-okaidia',
  'prism-solarizedlight',
  'prism-tomorrow',
  'prism-twilight',
  'prism-coy',
  'prism-dark',
  'prism-funky'
] as const

export const DEFAULT_FILE_NAME_PATTERNS = [
  '{filename}',
  '{filename}-{date}',
  '{filename}-{datetime}',
  '{date}-{filename}',
  'export-{filename}'
] as const

export const createDefaultPreset = (exportType: 'pdf' | 'html'): ExportPreset => {
  const now = Date.now()
  return {
    id: `preset-${now}-${Math.random().toString(36).slice(2, 8)}`,
    name: exportType === 'pdf' ? 'Default PDF' : 'Default HTML',
    isDefault: true,
    createdAt: now,
    updatedAt: now,
    exportType,
    theme: 'light',
    codeHighlightStyle: 'prism',
    embedImages: true,
    renderMermaid: true,
    mermaidTheme: 'default',
    renderKatex: true,
    pageMargin: {
      top: 25,
      right: 25,
      bottom: 25,
      left: 25
    },
    headerFooterEnabled: false,
    headerText: '',
    footerText: '',
    headerFooterStyled: true,
    fileNamePattern: '{filename}',
    printOptimization: true,
    extraCss: ''
  }
}

export const createEmptyExportPresetState = (): ExportPresetState => ({
  presets: [createDefaultPreset('pdf'), createDefaultPreset('html')],
  activePresetId: null
})
