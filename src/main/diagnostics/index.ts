import os from 'os'
import path from 'path'
import fsPromises from 'fs/promises'
import log from 'electron-log'
import { app, dialog, shell, BrowserWindow } from 'electron'

const MAX_LOGS = 2000

interface LogEntry {
  timestamp: number
  level: string
  source: 'main' | 'renderer' | 'muya'
  category: string
  message: string
  data?: Record<string, unknown>
  stack?: string
  windowId?: number
}

interface DiagnosticPackage {
  version: string
  generatedAt: number
  environment: {
    appVersion: string
    platform: string
    arch: string
    electronVersion: string
    nodeVersion: string
    uptime: number
    totalMemory: number
    freeMemory: number
  }
  windows: Array<{
    id: number
    type: string
    title: string
    url: string
  }>
  recentErrors: LogEntry[]
  recentLogs: LogEntry[]
  preferences: Record<string, unknown>
}

class Diagnostics {
  private static instance: Diagnostics
  private logs: LogEntry[] = []
  private accessor: unknown | null = null

  private constructor() {
    this.setupLogHooks()
  }

  static getInstance(): Diagnostics {
    if (!Diagnostics.instance) {
      Diagnostics.instance = new Diagnostics()
    }
    return Diagnostics.instance
  }

  setAccessor(accessor: unknown): void {
    this.accessor = accessor
  }

  private setupLogHooks(): void {
    const originalError = console.error
    const originalWarn = console.warn

    console.error = (...args: unknown[]) => {
      this.addLog('error', 'app', String(args[0]), { args: args.slice(1) })
      originalError.apply(console, args)
    }

    console.warn = (...args: unknown[]) => {
      this.addLog('warn', 'app', String(args[0]), { args: args.slice(1) })
      originalWarn.apply(console, args)
    }
  }

  addLog(
    level: string,
    category: string,
    message: string,
    data?: Record<string, unknown>,
    source: 'main' | 'renderer' | 'muya' = 'main',
    windowId?: number,
    stack?: string
  ): void {
    const entry: LogEntry = {
      timestamp: Date.now(),
      level,
      source,
      category,
      message,
      data,
      windowId,
      stack
    }

    this.logs.push(entry)
    if (this.logs.length > MAX_LOGS) {
      this.logs.shift()
    }

    const prefix = `[${source}:${category}]`
    const logMessage = data ? `${prefix} ${message} ${JSON.stringify(data)}` : `${prefix} ${message}`

    switch (level) {
      case 'error':
        log.error(logMessage, stack || '')
        break
      case 'warn':
        log.warn(logMessage)
        break
      case 'info':
        log.info(logMessage)
        break
      default:
        log.debug(logMessage)
    }
  }

  error(category: string, message: string, error?: Error, data?: Record<string, unknown>, windowId?: number): void {
    this.addLog('error', category, message, data, 'main', windowId, error?.stack)
  }

  warn(category: string, message: string, data?: Record<string, unknown>, windowId?: number): void {
    this.addLog('warn', category, message, data, 'main', windowId)
  }

  info(category: string, message: string, data?: Record<string, unknown>, windowId?: number): void {
    this.addLog('info', category, message, data, 'main', windowId)
  }

  addRendererLog(entry: Omit<LogEntry, 'timestamp' | 'source'> & { source?: 'renderer' }): void {
    this.addLog(entry.level, entry.category, entry.message, entry.data, 'renderer', entry.windowId, entry.stack)
  }

  addMuyaLog(entry: Omit<LogEntry, 'timestamp' | 'source'> & { source?: 'muya' }): void {
    this.addLog(entry.level, entry.category, entry.message, entry.data, 'muya', entry.windowId, entry.stack)
  }

  async generatePackage(): Promise<DiagnosticPackage> {
    const accessor = this.accessor as {
      preferences?: { getAll?: () => Record<string, unknown> }
      windowManager?: { windows?: Map<number, { type: string; win?: { browserWindow?: BrowserWindow } }> }
    } | null

    const windows: DiagnosticPackage['windows'] = []
    if (accessor?.windowManager?.windows) {
      for (const winInfo of accessor.windowManager.windows.values()) {
        const bw = winInfo?.win?.browserWindow
        if (bw && !bw.isDestroyed()) {
          windows.push({
            id: bw.id,
            type: winInfo.type || 'unknown',
            title: bw.getTitle(),
            url: bw.webContents.getURL()
          })
        }
      }
    }

    const errors = this.logs.filter(l => l.level === 'error').slice(-100)
    const recent = this.logs.slice(-500)

    return {
      version: '1.0',
      generatedAt: Date.now(),
      environment: {
        appVersion: app.getVersion(),
        platform: process.platform,
        arch: os.arch(),
        electronVersion: process.versions.electron,
        nodeVersion: process.versions.node,
        uptime: process.uptime() * 1000,
        totalMemory: os.totalmem(),
        freeMemory: os.freemem()
      },
      windows,
      recentErrors: errors,
      recentLogs: recent,
      preferences: accessor?.preferences?.getAll?.() || {}
    }
  }

  async exportPackage(): Promise<string | null> {
    try {
      const pkg = await this.generatePackage()

      const defaultPath = path.join(
        app.getPath('downloads'),
        `marktext-diagnostics-${new Date().toISOString().replace(/[:.]/g, '-')}.json`
      )

      const result = await dialog.showSaveDialog({
        title: 'Export Diagnostic Package',
        defaultPath,
        filters: [{ name: 'JSON', extensions: ['json'] }]
      })

      if (result.canceled || !result.filePath) {
        this.info('app', 'Diagnostic package export canceled')
        return null
      }

      await fsPromises.writeFile(result.filePath, JSON.stringify(pkg, null, 2))
      this.info('app', 'Diagnostic package exported', { filePath: result.filePath })
      return result.filePath
    } catch (error) {
      this.error('app', 'Failed to export diagnostic package', error as Error)
      throw error
    }
  }

  getLogDirectory(): string {
    return path.join(app.getPath('userData'), 'logs')
  }

  clearLogs(): void {
    this.logs = []
    this.info('app', 'Logs cleared')
  }
}

const diagnostics = Diagnostics.getInstance()
export default diagnostics
