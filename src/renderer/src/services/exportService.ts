import ExportHtml from 'muya/lib/utils/exportHtml'
import { getImageInfo } from 'muya/lib/utils'
import { ipcRenderer } from 'electron'
import ExportDocumentBuilder, {
  ExportDocumentOptions,
  ExportResourceContext
} from './exportDocumentBuilder'

const EXPORT_CHANNELS = {
  CHOOSE_SAVE_PATH: 'export:choose-save-path',
  SAVE_HTML: 'export:save-html',
  SAVE_PDF: 'export:save-pdf'
} as const

const EXPORT_TYPE_CONFIG = {
  html: {
    printOptimization: false,
    renderStatic: false,
    saveChannel: EXPORT_CHANNELS.SAVE_HTML,
    ext: 'html',
    filterName: 'HTML Files'
  },
  pdf: {
    printOptimization: true,
    renderStatic: true,
    saveChannel: EXPORT_CHANNELS.SAVE_PDF,
    ext: 'pdf',
    filterName: 'PDF Files'
  }
} as const

type ExportType = keyof typeof EXPORT_TYPE_CONFIG

class ExportService {
  private _documentBuilder: ExportDocumentBuilder

  constructor() {
    this._documentBuilder = new ExportDocumentBuilder()
  }

  getDocumentBuilder(): ExportDocumentBuilder {
    return this._documentBuilder
  }

  async generateContentHtml(
    muya: any,
    toc?: string
  ): Promise<{ html: string; resourceContext: ExportResourceContext }> {
    const exporter = new ExportHtml(muya.markdown, muya)
    return exporter.generate({ toc: toc || '' })
  }

  async generateFullHtml(muya: any, options: ExportOptions = {}): Promise<string> {
    const { contentHtml, resourceContext, documentOptions } = this._parseOptions(
      muya,
      options
    )
    const resolvedHtml = this._maybeResolveImageSources(
      contentHtml,
      documentOptions.renderStatic
    )
    return this._documentBuilder.build(resolvedHtml, resourceContext, documentOptions)
  }

  async exportHtml(muya: any, options: ExportOptions = {}): Promise<void> {
    return this._export('html', muya, options)
  }

  async exportPdf(muya: any, options: ExportOptions = {}): Promise<void> {
    return this._export('pdf', muya, options)
  }

  private async _export(
    type: ExportType,
    muya: any,
    options: ExportOptions = {}
  ): Promise<void> {
    const config = EXPORT_TYPE_CONFIG[type]
    const fullOptions: ExportOptions = {
      ...options,
      printOptimization: config.printOptimization,
      renderStatic: config.renderStatic
    }

    const fullPath = await this._chooseSavePath(muya, fullOptions, config.ext, config.filterName)
    if (!fullPath) return

    const html = await this.generateFullHtml(muya, fullOptions)
    await ipcRenderer.invoke(config.saveChannel, fullPath, html)
  }

  private _parseOptions(
    muya: any,
    options: ExportOptions
  ): {
    contentHtml: string
    resourceContext: ExportResourceContext
    documentOptions: ExportDocumentOptions & { renderStatic?: boolean }
  } {
    const defaults: ExportOptions = {
      title: '',
      toc: '',
      printOptimization: false,
      header: null,
      footer: null,
      headerFooterStyled: undefined,
      extraCss: '',
      renderStatic: false
    }
    const opts = { ...defaults, ...options }
    const { html: contentHtml, resourceContext } = this._generateContent(muya, opts.toc)

    const documentOptions: ExportDocumentOptions & { renderStatic?: boolean } = {
      title: opts.title,
      printOptimization: opts.printOptimization,
      header: opts.header,
      footer: opts.footer,
      headerFooterStyled: opts.headerFooterStyled,
      extraCss: opts.extraCss,
      renderStatic: opts.renderStatic
    }

    return { contentHtml, resourceContext, documentOptions }
  }

  private _generateContent(
    muya: any,
    toc?: string
  ): { html: string; resourceContext: ExportResourceContext } {
    const exporter = new ExportHtml(muya.markdown, muya)
    return exporter.generate({ toc: toc || '' })
  }

  private async _chooseSavePath(
    muya: any,
    options: ExportOptions,
    ext: string,
    filterName: string
  ): Promise<string | null> {
    return await ipcRenderer.invoke(EXPORT_CHANNELS.CHOOSE_SAVE_PATH, {
      markdown: muya?.markdown,
      title: options.title,
      ext,
      filterName
    })
  }

  private _maybeResolveImageSources(html: string, renderStatic?: boolean): string {
    if (!renderStatic) return html
    const container = document.createElement('div')
    container.innerHTML = html
    const images = container.getElementsByTagName('img')
    for (const image of Array.from(images)) {
      const rawSrc = image.getAttribute('src') ?? ''
      image.src = getImageInfo(rawSrc).src
    }
    return container.innerHTML
  }
}

export interface ExportOptions {
  title?: string
  toc?: string
  printOptimization?: boolean
  header?: { type: number; left: string; center: string; right: string } | null
  footer?: { type: number; left: string; center: string; right: string } | null
  headerFooterStyled?: boolean | undefined
  extraCss?: string
  renderStatic?: boolean
}

export default ExportService
