import { URL_REG, DATA_URL_REG, IMAGE_EXT_REG } from '../config'
import path from 'pathe'

const IMAGE_SYNTAX_REG = /!\[([^\]]*)\]\(([^)\s]+)(?:\s+["']([^"']*)["'])?\)/g

const isAbsolutePath = (src) => {
  return /^(?:\/|\\\\|[a-zA-Z]:\\|[a-zA-Z]:\/)/.test(src)
}

const isExternalUrl = (src) => {
  return URL_REG.test(src) || /^https?:\/\//i.test(src)
}

const isDataUrl = (src) => {
  return DATA_URL_REG.test(src)
}

const resolveImageSrc = (src, baseUrl = window.DIRNAME) => {
  const imageExtension = IMAGE_EXT_REG.test(src)
  const isUrl = URL_REG.test(src) || (imageExtension && /^file:\/\/.+/.test(src))

  if (imageExtension) {
    const isAbsoluteLocal = /^(?:\/|\\\\|[a-zA-Z]:\\|[a-zA-Z]:\/)/.test(src)

    if (isUrl || (!isAbsoluteLocal && !baseUrl)) {
      return {
        isUnknownType: false,
        src
      }
    }

    return {
      isUnknownType: false,
      src: 'file://' + path.resolve(baseUrl, src)
    }
  }

  if (isUrl && !imageExtension) {
    return {
      isUnknownType: true,
      src
    }
  }

  if (DATA_URL_REG.test(src)) {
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

const extractImagesFromMarkdown = (markdown, baseDir) => {
  const images = []

  let match
  IMAGE_SYNTAX_REG.lastIndex = 0

  while ((match = IMAGE_SYNTAX_REG.exec(markdown)) !== null) {
    const fullMatch = match[0]
    const alt = match[1] || ''
    const src = match[2] || ''
    const title = match[3] || ''

    const beforeMatch = markdown.substring(0, match.index)
    const line = beforeMatch.split('\n').length - 1
    const column = match.index - beforeMatch.lastIndexOf('\n')

    const info = resolveImageSrc(src, baseDir)
    const resolvedSrc = info.src || src

    let category = 'local'
    if (isDataUrl(src)) {
      category = 'data'
    } else if (isExternalUrl(src)) {
      category = 'external'
    } else if (info.isUnknownType) {
      category = 'external'
    } else if (!resolvedSrc || resolvedSrc === '') {
      category = 'missing'
    }

    const absolutePath = resolvedSrc.replace(/^file:\/\/\/?/, '/')

    images.push({
      id: `img_${line}_${column}_${src.length}`,
      alt,
      src,
      originalSrc: src,
      title,
      absolutePath,
      resolvedSrc,
      category,
      line,
      column,
      raw: fullMatch,
      isAbsolute: isAbsolutePath(src)
    })
  }

  return images
}

export const scanImageResources = (markdown, options = {}) => {
  const {
    baseDirectory = window.DIRNAME || null,
    markdownPath = null,
    fileExistenceMap = {}
  } = options

  const referencedImages = extractImagesFromMarkdown(markdown, baseDirectory)

  const usedImagePaths = new Set()

  referencedImages.forEach((img) => {
    if (img.category !== 'external' && img.category !== 'data') {
      const normalizedPath = img.absolutePath.replace(/\\/g, '/')
      usedImagePaths.add(normalizedPath)

      if (fileExistenceMap[normalizedPath] === false) {
        img.category = 'missing'
      } else if (fileExistenceMap[normalizedPath] === true) {
        img.category = 'local'
      }
    }
  })

  return {
    images: referencedImages,
    localImages: referencedImages.filter((img) => img.category === 'local'),
    missingImages: referencedImages.filter((img) => img.category === 'missing'),
    externalImages: referencedImages.filter((img) => img.category === 'external'),
    dataImages: referencedImages.filter((img) => img.category === 'data'),
    unusedImages: [],
    usedImagePaths: [...usedImagePaths],
    markdownPath,
    baseDirectory
  }
}

export const convertToRelativePath = (absolutePath, baseDir) => {
  const cleanAbs = absolutePath.replace(/^file:\/\/\/?/, '/')
  const cleanBase = baseDir.replace(/^file:\/\/\/?/, '/')

  return './' + path.relative(cleanBase, cleanAbs).replace(/\\/g, '/')
}

export const convertToAbsolutePath = (relativePath, baseDir) => {
  const cleanBase = baseDir.replace(/^file:\/\/\/?/, '/')
  return path.resolve(cleanBase, relativePath)
}

export const batchConvertToRelative = (images, baseDir) => {
  return images
    .filter((img) => img.isAbsolute && img.category === 'local')
    .map((img) => ({
      id: img.id,
      oldSrc: img.src,
      newSrc: convertToRelativePath(img.absolutePath, baseDir)
    }))
}

export const findImageAtPosition = (images, line, column) => {
  return (
    images.find(
      (img) =>
        img.line === line &&
        column >= img.column &&
        column <= img.column + img.raw.length
    ) || null
  )
}
