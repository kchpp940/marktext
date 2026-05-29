export const MUYA_REQUIRED_STYLES = Object.freeze([
  'katex',
  'prism',
  'github-markdown',
  'export',
  'footer-header'
])

export const MUYA_PREVIEW_STYLES = Object.freeze(['katex', 'prism'])

export const MUYA_EXPORT_STYLES = Object.freeze([
  'github-markdown',
  'prism',
  'katex',
  'export',
  'footer-header'
])

let _styleProvider = null

function injectStyleElement(id, cssText, media = '') {
  if (typeof document === 'undefined') return null
  const existing = document.getElementById(id)
  if (existing) {
    existing.textContent = cssText
    return existing
  }
  const style = document.createElement('style')
  style.id = id
  if (media) style.media = media
  style.textContent = cssText
  document.head.appendChild(style)
  return style
}

const StyleRegistry = {
  getRequiredStyleNames() {
    return MUYA_REQUIRED_STYLES
  },

  getPreviewStyleNames() {
    return MUYA_PREVIEW_STYLES
  },

  getExportStyleNames() {
    return MUYA_EXPORT_STYLES
  },

  setStyleProvider(provider) {
    _styleProvider = provider
  },

  getStyleProvider() {
    return _styleProvider
  },

  get(name) {
    if (_styleProvider && typeof _styleProvider.get === 'function') {
      return _styleProvider.get(name)
    }
    return ''
  },

  injectPreviewStyles() {
    if (!_styleProvider) return
    for (const name of MUYA_PREVIEW_STYLES) {
      const cssText = this.get(name)
      if (cssText) {
        injectStyleElement(`ag-style-${name}`, cssText)
      }
    }
  },

  getKatexCss() { return this.get('katex') },
  getPrismCss() { return this.get('prism') },
  getThemeCss(themeName) { return this.get(`theme-${themeName}`) },
  getExportCss() { return this.get('export') },
  getGithubMarkdownCss() { return this.get('github-markdown') },
  getFooterHeaderCss() { return this.get('footer-header') }
}

export default StyleRegistry
export { injectStyleElement }
