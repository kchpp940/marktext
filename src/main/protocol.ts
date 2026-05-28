import { protocol } from 'electron'
import path from 'path'
import fs from 'fs'
import log from 'electron-log'
import { getMuyaDistPath, getRendererDistPath, getIconsPath } from './paths'

export const MUYA_SCHEME = 'mt-muya'
export const STATIC_SCHEME = 'mt-static'

function getContentType(ext: string): string {
  const types: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.eot': 'application/vnd.ms-fontobject',
    '.wasm': 'application/wasm'
  }
  return types[ext] || 'application/octet-stream'
}

async function serveFile(rootDir: string, relativeUrl: string): Promise<Response> {
  const filePath = path.join(rootDir, decodeURIComponent(relativeUrl))
  if (!filePath.startsWith(rootDir)) {
    return new Response(null, { status: 403 })
  }
  try {
    const stats = await fs.promises.stat(filePath)
    if (!stats.isFile()) {
      return new Response(null, { status: 404 })
    }
    const ext = path.extname(filePath).toLowerCase()
    const data = await fs.promises.readFile(filePath)
    return new Response(data, {
      headers: {
        'Content-Type': getContentType(ext),
        'Cache-Control': 'public, max-age=31536000'
      }
    })
  } catch {
    return new Response(null, { status: 404 })
  }
}

function registerMuyaProtocol(): void {
  const root = getMuyaDistPath()
  protocol.handle(MUYA_SCHEME, (request) => {
    const url = request.url.slice(`${MUYA_SCHEME}://`.length)
    return serveFile(root, url)
  })
}

function registerStaticProtocol(): void {
  const roots = [getRendererDistPath(), getIconsPath()]
  protocol.handle(STATIC_SCHEME, async (request) => {
    const url = request.url.slice(`${STATIC_SCHEME}://`.length)
    for (const root of roots) {
      const resp = await serveFile(root, url)
      if (resp.status === 200) return resp
    }
    log.warn(`[Protocol] Static resource not found: ${url}`)
    return new Response(null, { status: 404 })
  })
}

export function registerProtocols(): void {
  try {
    if (!protocol.isProtocolRegistered(MUYA_SCHEME)) {
      registerMuyaProtocol()
      log.info(`[Protocol] Registered ${MUYA_SCHEME}://`)
    }
    if (!protocol.isProtocolRegistered(STATIC_SCHEME)) {
      registerStaticProtocol()
      log.info(`[Protocol] Registered ${STATIC_SCHEME}://`)
    }
  } catch (err) {
    log.error('[Protocol] Failed to register protocols:', err)
  }
}

export function registerSchemesAsPrivileged(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MUYA_SCHEME,
      privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true }
    },
    {
      scheme: STATIC_SCHEME,
      privileges: { secure: true, standard: true, supportFetchAPI: true, corsEnabled: true }
    }
  ])
}

export function getMuyaUrl(resourcePath: string): string {
  return `${MUYA_SCHEME}://${resourcePath}`
}

export function getStaticUrl(resourcePath: string): string {
  return `${STATIC_SCHEME}://${resourcePath}`
}
