import ExportService from './exportService'
import ExportPreviewManager from './exportPreviewManager'

class MarkdownPrint {
  private _exportService: ExportService
  private _previewManager: ExportPreviewManager

  constructor() {
    this._exportService = new ExportService()
    this._previewManager = new ExportPreviewManager()
  }

  getExportService(): ExportService {
    return this._exportService
  }

  getPreviewManager(): ExportPreviewManager {
    return this._previewManager
  }

  renderMarkdown(html: string, renderStatic?: boolean): void {
    this.clearup()
    this._previewManager.render(html, renderStatic)
  }

  clearup(): void {
    this._previewManager.clear()
  }
}

export default MarkdownPrint
