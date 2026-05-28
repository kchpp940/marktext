import path from 'path'
import fs from 'fs'
import { app } from 'electron'
import { isDevMode, isOsx, isWindows } from './config'

const PROJECT_ROOT = path.resolve(__dirname, '../../..')
const SOURCE_ROOT = path.join(PROJECT_ROOT, 'src')
const DIST_ROOT = path.join(PROJECT_ROOT, 'dist')
const RESOURCES_ROOT = path.join(PROJECT_ROOT, 'resources')

export function getUserDataPath(): string {
  return app.getPath('userData')
}

export function getAppDataPath(): string {
  return app.getPath('appData')
}

export function getDocumentsPath(): string {
  return app.getPath('documents')
}

export function getHomePath(): string {
  return app.getPath('home')
}

export function getTempPath(): string {
  return app.getPath('temp')
}

export function getMainDistPath(): string {
  if (isDevMode) {
    return path.join(DIST_ROOT, 'electron')
  }
  try {
    return path.dirname(app.getAppPath())
  } catch {
    return path.join(DIST_ROOT, 'electron')
  }
}

export function getRendererDistPath(): string {
  if (isDevMode) {
    return path.join(DIST_ROOT, 'renderer')
  }
  try {
    return path.join(path.dirname(app.getAppPath()), 'renderer')
  } catch {
    return path.join(DIST_ROOT, 'renderer')
  }
}

export function getPreloadDistPath(): string {
  if (isDevMode) {
    return path.join(DIST_ROOT, 'electron')
  }
  try {
    return path.dirname(app.getAppPath())
  } catch {
    return path.join(DIST_ROOT, 'electron')
  }
}

export function getMuyaDistPath(): string {
  if (isDevMode) {
    return path.join(SOURCE_ROOT, 'muya', 'lib')
  }
  if (process.resourcesPath) {
    return path.join(process.resourcesPath, 'muya')
  }
  try {
    return path.join(app.getAppPath(), 'muya')
  } catch {
    return path.join(SOURCE_ROOT, 'muya', 'lib')
  }
}

export function getIconsPath(): string {
  if (isDevMode) {
    return path.join(RESOURCES_ROOT, 'icons')
  }
  if (process.resourcesPath) {
    return path.join(process.resourcesPath, 'icons')
  }
  try {
    return path.join(app.getAppPath(), 'icons')
  } catch {
    return path.join(RESOURCES_ROOT, 'icons')
  }
}

export function getIconPath(iconName: string = 'icon'): string {
  const iconsDir = getIconsPath()
  const ext = isOsx ? 'icns' : isWindows ? 'ico' : 'png'
  const fullName = iconName.endsWith(`.${ext}`) ? iconName : `${iconName}.${ext}`
  const iconPath = path.join(iconsDir, fullName)
  if (fs.existsSync(iconPath)) {
    return iconPath
  }
  const fallback = path.join(iconsDir, `icon.${ext}`)
  return fs.existsSync(fallback) ? fallback : ''
}

export function getPreloadScriptPath(): string {
  return path.join(getPreloadDistPath(), 'preload.js')
}

export function getRendererURL(windowId: number = 0): string {
  if (isDevMode) {
    const port = process.env.DEV_SERVER_PORT || '9080'
    return `http://localhost:${port}?windowId=${windowId}`
  }
  return `file://${path.join(getRendererDistPath(), 'index.html')}?windowId=${windowId}`
}

export function getSettingsRendererURL(): string {
  if (isDevMode) {
    const port = process.env.DEV_SERVER_PORT || '9080'
    return `http://localhost:${port}?settings=1`
  }
  return `file://${path.join(getRendererDistPath(), 'index.html')}?settings=1`
}

export function resolveMuyaResource(...segments: string[]): string {
  return path.join(getMuyaDistPath(), ...segments)
}

export function resolveStaticResource(relativePath: string): string {
  const devPath = path.join(RESOURCES_ROOT, relativePath)
  if (isDevMode && fs.existsSync(devPath)) {
    return devPath
  }
  const prodPath = path.join(DIST_ROOT, relativePath)
  if (fs.existsSync(prodPath)) {
    return prodPath
  }
  return devPath
}
