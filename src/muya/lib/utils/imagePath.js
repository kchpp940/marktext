const getImagePathAPI = () => {
  if (typeof window !== 'undefined' && window.imagePath) {
    return window.imagePath
  }

  return {
    pathToFileURL: (filePath) => filePath,
    fileURLToPath: (url) => url,
    escapeMarkdownImagePath: (src) => src,
    resolveImageSrcForDisplay: (src) => src,
    getFileNameFromPath: (path) => {
      if (!path) return ''
      const match = /(?:\/|\\)?([^./\\]+)\.[a-z]+$/i.exec(path)
      return match && match[1] ? match[1] : ''
    },
    generateMarkdownImage: ({ alt = '', src = '', title = '' }) => {
      let srcAndTitle = src
      if (title) {
        if (/["\\]/.test(title)) {
          title = title.replace(/(["\\])/g, '\\$1')
        }
        srcAndTitle += ` "${title}"`
      }
      return `![${alt}](${srcAndTitle})`
    }
  }
}

export const pathToFileURL = (filePath) => {
  return getImagePathAPI().pathToFileURL(filePath)
}

export const fileURLToPath = (url) => {
  return getImagePathAPI().fileURLToPath(url)
}

export const escapeMarkdownImagePath = (src) => {
  return getImagePathAPI().escapeMarkdownImagePath(src)
}

export const resolveImageSrcForDisplay = (src, baseUrl) => {
  const api = getImagePathAPI()
  if (api.resolveImageSrcForDisplay.length === 2) {
    return api.resolveImageSrcForDisplay(src, baseUrl)
  }
  return api.resolveImageSrcForDisplay(src)
}

export const getFileNameFromPath = (path) => {
  return getImagePathAPI().getFileNameFromPath(path)
}

export const generateMarkdownImage = ({ alt = '', src = '', title = '' }) => {
  return getImagePathAPI().generateMarkdownImage({ alt, src, title })
}

export const notifyImageError = (muya, message) => {
  if (muya && muya.eventCenter) {
    muya.eventCenter.dispatch('image-error', { message })
  }
  console.error('Image error:', message)
}

export default {
  pathToFileURL,
  fileURLToPath,
  escapeMarkdownImagePath,
  resolveImageSrcForDisplay,
  getFileNameFromPath,
  generateMarkdownImage,
  notifyImageError
}
