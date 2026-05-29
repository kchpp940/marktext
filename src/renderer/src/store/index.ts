import { ref } from 'vue'
import { createPinia, defineStore } from 'pinia'

const sendLogToMain = (level: string, category: string, message: string, data?: Record<string, unknown>, stack?: string) => {
  try {
    window.electron.ipcRenderer.send('diagnostics::log', {
      level,
      category,
      message,
      data,
      stack,
      source: 'renderer'
    })
  } catch (e) {
    // Ignore send errors
  }
}

window.onerror = (message, source, lineno, colno, error) => {
  sendLogToMain('error', 'renderer', String(message), { source, lineno, colno }, error?.stack)
  return false
}

window.onunhandledrejection = (event) => {
  const reason = event.reason
  const message = reason instanceof Error ? reason.message : String(reason)
  const stack = reason instanceof Error ? reason.stack : undefined
  sendLogToMain('error', 'renderer', `Unhandled promise rejection: ${message}`, undefined, stack)
}

const originalConsoleError = console.error
const originalConsoleWarn = console.warn

console.error = (...args: unknown[]) => {
  sendLogToMain('error', 'renderer', String(args[0]), { args: args.slice(1) })
  originalConsoleError.apply(console, args)
}

console.warn = (...args: unknown[]) => {
  sendLogToMain('warn', 'renderer', String(args[0]), { args: args.slice(1) })
  originalConsoleWarn.apply(console, args)
}

const pinia = createPinia()

// Main store for global states.
export const useMainStore = defineStore('main', () => {
  // Platform of system: 'darwin' | 'win32' | 'linux'
  const platform = ref<NodeJS.Platform>(window.electron.process.platform)
  // MarkText version string
  const appVersion = ref<string>(window.electron.process.env.MARKTEXT_VERSION_STRING ?? '')
  // Whether current window is active or focused
  const windowActive = ref(true)
  // Whether MarkText is initialized
  const init = ref(false)

  function SET_WIN_STATUS(status: boolean): void {
    windowActive.value = status
  }

  function SET_INITIALIZED(): void {
    init.value = true
  }

  function LISTEN_WIN_STATUS(): void {
    window.electron.ipcRenderer.on('mt::window-active-status', (_e, status) => {
      // Main sends `{ status: boolean }` per IPC contract — narrow at the boundary.
      const flag = (status as unknown as { status?: boolean } | undefined)?.status
      windowActive.value = !!flag
    })
  }

  return {
    platform,
    appVersion,
    windowActive,
    init,
    SET_WIN_STATUS,
    SET_INITIALIZED,
    LISTEN_WIN_STATUS
  }
})

export default pinia
