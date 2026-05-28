/**
 * Pure path utilities — no runtime dependencies (no `window`, no Muya config).
 *
 * Shared by main process and renderer process.
 * Muya rendering-layer logic lives in `muya/lib/utils/imagePath.js` instead.
 */

export const toUnixPath = (src: string): string => {
  return src.replace(/\\/g, '/')
}

export const cleanFilePrefix = (src: string): string => {
  return src.replace(/^file:\/\/\/?/, '/')
}

export const isFileUrl = (src: string): boolean => {
  return /^file:\/\/.+/.test(src)
}

export const isAbsolutePath = (src: string): boolean => {
  return /^(?:\/|\\\\|[a-zA-Z]:\\|[a-zA-Z]:\/)/.test(src)
}

export const encodePathForMarkdown = (src: string): string => {
  return src.replace(/ /g, '%20')
}

export const decodePathFromMarkdown = (src: string): string => {
  return src.replace(/%20/g, ' ')
}

export const pathToFileUrl = (src: string, isWindows: boolean = false): string => {
  if (isFileUrl(src)) {
    return src
  }

  const unixSrc = toUnixPath(src)

  if (isWindows) {
    if (/^[a-zA-Z]:\//.test(unixSrc)) {
      return `file:///${unixSrc}`
    } else if (/^\\\\\?\\/.test(src)) {
      return `file:///${src.substring(4).replace(/\\/g, '/')}`
    }
  }

  if (/^\//.test(unixSrc)) {
    return `file://${unixSrc}`
  }

  return src
}

export const fileUrlToPath = (src: string): string => {
  if (!isFileUrl(src)) {
    return src
  }
  return cleanFilePrefix(src)
}

export const hasImageExtension = (src: string): boolean => {
  return /\.(?:jpeg|jpg|png|gif|svg|webp)(?=\?|$)/i.test(src)
}

export const convertToRelative = (absolutePath: string, baseDir: string): string => {
  const path = require('path') as typeof import('path')
  const cleanAbs = cleanFilePrefix(absolutePath)
  const cleanBase = cleanFilePrefix(baseDir)
  return './' + toUnixPath(path.relative(cleanBase, cleanAbs))
}
