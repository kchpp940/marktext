import os from 'os'

export const PLATFORM = process.platform as 'darwin' | 'linux' | 'win32'

export const isOsx = PLATFORM === 'darwin'
export const isWindows = PLATFORM === 'win32'
export const isLinux = PLATFORM === 'linux'

export const isDevMode = process.env.NODE_ENV === 'development'
export const isProduction = process.env.NODE_ENV === 'production'

export const CPU_COUNT = os.cpus().length
export const TOTAL_MEMORY = os.totalmem()

export const MARKTEXT_VERSION = process.env.MARKTEXT_VERSION_STRING || '0.0.0'
export const MARKTEXT_COMMIT = process.env.MARKTEXT_COMMIT || 'unknown'

export const APP_NAME = 'MarkText'
export const APP_BUNDLE_ID = 'com.github.marktext.marktext'

export default {
  PLATFORM,
  isOsx,
  isWindows,
  isLinux,
  isDevMode,
  isProduction,
  CPU_COUNT,
  TOTAL_MEMORY,
  MARKTEXT_VERSION,
  MARKTEXT_COMMIT,
  APP_NAME,
  APP_BUNDLE_ID
}
