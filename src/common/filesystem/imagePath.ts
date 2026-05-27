import pathe from 'pathe'
import { URL_REG, DATA_URL_REG } from './constants'

const isAbsolutePath = (path: string): boolean => {
  if (!path) return false
  return pathe.isAbsolute(path)
}

const resolveRelativePath = (src: string, baseUrl?: string): string => {
  if (!src) return ''
  if (URL_REG.test(src) || DATA_URL_REG.test(src) || src.startsWith('file://')) {
    return src
  }

  let decodedSrc = src
  try {
    if (/%[0-9a-fA-F]{2}/.test(src)) {
      decodedSrc = decodeURI(src)
    }
  } catch (e) {
    // Use original if decode fails
  }

  if (isAbsolutePath(decodedSrc)) {
    return decodedSrc
  }

  if (baseUrl) {
    try {
      return pathe.resolve(baseUrl, decodedSrc)
    } catch (e) {
      console.warn('Failed to resolve relative path:', e)
      return decodedSrc
    }
  }
  return decodedSrc
}

export const pathToFileURL = (filePath: string): string => {
  if (!filePath) return ''

  if (/^[a-zA-Z]:\\/.test(filePath) || /^[a-zA-Z]:\//.test(filePath)) {
    let pathname = filePath.replace(/\\/g, '/')
    pathname = '/' + pathname
    pathname = encodeURI(pathname)
      .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
    return 'file://' + pathname
  }

  if (/^\\\\[^\\]/.test(filePath)) {
    let pathname = filePath.replace(/\\/g, '/')
    pathname = encodeURI(pathname)
      .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
    return 'file:' + pathname
  }

  if (pathe.isAbsolute(filePath)) {
    let pathname = filePath.replace(/\\/g, '/')
    pathname = encodeURI(pathname)
      .replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).padStart(2, '0'))
    return 'file://' + pathname
  }

  return filePath
}

export const fileURLToPath = (url: string): string => {
  if (!url) return ''
  let pathname = url

  if (pathname.startsWith('file://')) {
    pathname = pathname.slice(7)
  } else if (pathname.startsWith('file:')) {
    pathname = pathname.slice(5)
  }

  if (/%[0-9a-fA-F]{2}/.test(pathname)) {
    try {
      pathname = decodeURIComponent(pathname)
    } catch (e) {
      // Use original if decode fails
    }
  }

  if (/^\/[a-zA-Z]:\//.test(pathname)) {
    pathname = pathname.slice(1)
  } else if (/^\/[a-zA-Z]:$/.test(pathname)) {
    pathname = pathname.slice(1) + '/'
  }

  return pathname
}

export const escapeMarkdownImagePath = (src: string): string => {
  if (!src) return ''

  if (URL_REG.test(src)) {
    return encodeURI(src)
  }

  if (DATA_URL_REG.test(src)) {
    return src
  }

  if (src.startsWith('file://')) {
    return src
  }

  let result = encodeURI(src)

  result = result
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29')

  return result
}

export const resolveImageSrcForDisplay = (src: string, baseUrl?: string): string => {
  if (!src) return ''

  if (URL_REG.test(src) || DATA_URL_REG.test(src)) {
    return src
  }

  if (src.startsWith('file://')) {
    return src
  }

  const resolvedPath = resolveRelativePath(src, baseUrl)

  if (URL_REG.test(resolvedPath) || DATA_URL_REG.test(resolvedPath) || resolvedPath.startsWith('file://')) {
    return resolvedPath
  }

  return pathToFileURL(resolvedPath)
}

export const getFileNameFromPath = (path: string): string => {
  if (!path) return ''
  try {
    let decoded = path
    if (path.startsWith('file://')) {
      decoded = fileURLToPath(path)
    } else if (/%[0-9a-fA-F]{2}/.test(path)) {
      try {
        decoded = decodeURI(path)
      } catch (e) {
        // Use original if decode fails
      }
    }
    const match = /(?:\/|\\)?([^./\\]+)\.[a-z]+$/i.exec(decoded)
    return match && match[1] ? match[1] : ''
  } catch (e) {
    return ''
  }
}

export const generateMarkdownImage = ({
  alt = '',
  src = '',
  title = ''
}: {
  alt?: string
  src?: string
  title?: string
}): string => {
  const escapedSrc = escapeMarkdownImagePath(src)
  let srcAndTitle = escapedSrc

  if (title) {
    if (/["\\]/.test(title)) {
      title = title.replace(/(["\\])/g, '\\$1')
    }
    srcAndTitle += ` "${title}"`
  }

  return `![${alt}](${srcAndTitle})`
}

export default {
  pathToFileURL,
  fileURLToPath,
  escapeMarkdownImagePath,
  resolveImageSrcForDisplay,
  getFileNameFromPath,
  generateMarkdownImage
}
