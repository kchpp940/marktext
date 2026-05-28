import { app } from 'electron'
import { isDevMode, isProduction, MARKTEXT_VERSION } from './config'
import { getUserDataPath } from './paths'

export interface AppEnvironment {
  isDevMode: boolean
  isProduction: boolean
  version: string
  platform: NodeJS.Platform
  locale: string
  paths: {
    userDataPath: string
  }
}

let cachedEnv: AppEnvironment | null = null

export function getAppEnvironment(): AppEnvironment {
  if (cachedEnv) return cachedEnv

  cachedEnv = {
    isDevMode,
    isProduction,
    version: MARKTEXT_VERSION,
    platform: process.platform,
    locale: app.getLocale(),
    paths: {
      userDataPath: getUserDataPath()
    }
  }
  return cachedEnv
}

export function initEnvironment(): void {
  if (!process.env.MARKTEXT_VERSION_STRING) {
    process.env.MARKTEXT_VERSION_STRING = MARKTEXT_VERSION
  }
  if (isDevMode) {
    app.commandLine.appendSwitch('disable-http-cache')
  }
}
