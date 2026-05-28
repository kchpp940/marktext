/**
 * Muya renderer-layer image path resolution.
 *
 * Depends on: `window.DIRNAME`, `pathe`, Muya `config` regexes.
 * Pure string operations (no runtime deps) live in `common/pathUtils.ts` —
 * this file only composes those primitives into Muya-specific helpers.
 */
import path from 'pathe'
import { URL_REG, DATA_URL_REG } from '../config'
import {
  isAbsolutePath,
  isFileUrl,
  hasImageExtension,
  toUnixPath,
  cleanFilePrefix,
  pathToFileUrl,
  fileUrlToPath,
  encodePathForMarkdown,
  decodePathFromMarkdown,
  convertToRelative
} from '../../../common/pathUtils'

export const isExternalUrl = (src) => {
  return URL_REG.test(src) || /^https?:\/\//i.test(src)
}

export const isDataUrl = (src) => {
  return DATA_URL_REG.test(src)
}

export const resolveRelativeToAbsolute = (relativePath, baseDir) => {
  const cleanBase = cleanFilePrefix(baseDir)
  return path.resolve(cleanBase, relativePath)
}

export const resolveImageSrc = (src, baseUrl = window.DIRNAME) => {
  const hasExt = hasImageExtension(src)
  const isUrl = isExternalUrl(src) || (hasExt && isFileUrl(src))

  if (hasExt) {
    const isAbsLocal = isAbsolutePath(src)

    if (isUrl || (!isAbsLocal && !baseUrl)) {
      if (!isUrl && !baseUrl) {
        console.warn('"baseUrl" is not defined!')
      }
      return {
        isUnknownType: false,
        src
      }
    }

    const resolvedPath = resolveRelativeToAbsolute(src, baseUrl)
    return {
      isUnknownType: false,
      src: pathToFileUrl(resolvedPath)
    }
  }

  if (isUrl && !hasExt) {
    return {
      isUnknownType: true,
      src
    }
  }

  if (isDataUrl(src)) {
    return {
      isUnknownType: false,
      src
    }
  }

  return {
    isUnknownType: false,
    src: ''
  }
}

export const getImageInfo = (src, baseUrl = window.DIRNAME) => {
  return resolveImageSrc(src, baseUrl)
}

export const correctImageSrc = (src) => {
  if (src) {
    if (!isFileUrl(src) && !isExternalUrl(src) && !isDataUrl(src)) {
      src = pathToFileUrl(src)
    }
  }
  return src
}

export const getImageSrcForDom = (src) => {
  const info = resolveImageSrc(src)
  return encodePathForMarkdown(info.src)
}

export const getImageSrcForExport = (src) => {
  const info = resolveImageSrc(src)
  return toUnixPath(info.src)
}
