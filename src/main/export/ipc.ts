import { ipcMain, dialog, BrowserWindow } from 'electron'
import fsPromises from 'fs/promises'
import log from 'electron-log'

export const EXPORT_CHANNELS = {
  CHOOSE_SAVE_PATH: 'export:choose-save-path',
  SAVE_HTML: 'export:save-html',
  SAVE_PDF: 'export:save-pdf'
} as const

const deriveTitleFromMarkdown = (markdown: string): string => {
  if (!markdown) return 'untitled'
  const firstHeading = markdown.match(/^#{1,6}\s+(.+)$/m)
  if (firstHeading) {
    return firstHeading[1].replace(/[#*`]/g, '').trim()
  }
  return 'untitled'
}

const sanitizeFileName = (name: string): string => {
  return name.replace(/[<>:"/\\|?*]/g, '').trim() || 'untitled'
}

const getDefaultFileName = (
  markdown: string | undefined,
  overrideTitle: string | undefined,
  ext: string
): string => {
  const rawTitle = overrideTitle || deriveTitleFromMarkdown(markdown || '')
  const sanitized = sanitizeFileName(rawTitle)
  return `${sanitized}.${ext}`
}

export const registerExportIpc = (): void => {
  ipcMain.handle(
    EXPORT_CHANNELS.CHOOSE_SAVE_PATH,
    async (
      event,
      options: {
        markdown?: string
        title?: string
        ext: string
        filterName: string
      }
    ) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) return null

      const { markdown, title, ext, filterName } = options
      const defaultFileName = getDefaultFileName(markdown, title, ext)

      const { canceled, filePath } = await dialog.showSaveDialog(win, {
        defaultPath: defaultFileName,
        filters: [
          { name: filterName, extensions: [ext] },
          { name: 'All Files', extensions: ['*'] }
        ]
      })

      if (canceled || !filePath) return null
      return filePath
    }
  )

  ipcMain.handle(
    EXPORT_CHANNELS.SAVE_HTML,
    async (_event, filePath: string, html: string) => {
      try {
        await fsPromises.writeFile(filePath, html, 'utf8')
        log.info(`[Export] HTML saved to: ${filePath}`)
        return { success: true }
      } catch (err) {
        log.error('[Export] Failed to save HTML:', err)
        return { success: false, error: String(err) }
      }
    }
  )

  ipcMain.handle(
    EXPORT_CHANNELS.SAVE_PDF,
    async (event, filePath: string, html: string) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      if (!win) {
        return { success: false, error: 'No window found' }
      }

      try {
        const pdfWin = new BrowserWindow({
          width: 800,
          height: 600,
          show: false,
          webPreferences: {
            offscreen: true,
            nodeIntegration: false,
            contextIsolation: true
          }
        })

        await pdfWin.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
        )

        await new Promise<void>((resolve) => {
          pdfWin.webContents.on('did-finish-load', () => resolve())
          setTimeout(() => resolve(), 5000)
        })

        const pdfData = await pdfWin.webContents.printToPDF({
          pageSize: 'A4',
          printBackground: true
        })

        await fsPromises.writeFile(filePath, pdfData)
        pdfWin.close()

        log.info(`[Export] PDF saved to: ${filePath}`)
        return { success: true }
      } catch (err) {
        log.error('[Export] Failed to save PDF:', err)
        return { success: false, error: String(err) }
      }
    }
  )
}
