import manifest from '@/../common/styleManifest.json'

import katexCss from 'katex/dist/katex.css?inline'
import highlightCss from 'prismjs/themes/prism.css?inline'
import githubMarkdownCss from 'github-markdown-css/github-markdown.css?inline'
import muyaExportStyle from 'muya/lib/assets/styles/exportStyle.css?inline'
import muyaFooterHeaderStyle from 'muya/lib/assets/styles/headerFooterStyle.css?inline'

export type StyleEntry = {
  cssText: string
  media?: string
}

export type StyleName = keyof typeof manifest.requiredStyles | string

const STYLE_ELEMENT_IDS: Record<string, string> = {
  katex: 'ag-style-katex',
  prism: 'ag-style-prism',
  theme: 'ag-style-theme',
  export: 'ag-style-export'
}

const STATIC_STYLES: Record<string, string> = {
  katex: katexCss,
  prism: highlightCss,
  'github-markdown': githubMarkdownCss,
  export: muyaExportStyle,
  'footer-header': muyaFooterHeaderStyle
}

const registry = new Map<string, StyleEntry>()

function injectStyleElement(id: string, cssText: string, media = ''): HTMLStyleElement | null {
  if (typeof document === 'undefined') return null
  const existing = document.getElementById(id) as HTMLStyleElement | null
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

function removeStyleElement(id: string): void {
  if (typeof document === 'undefined') return
  const el = document.getElementById(id)
  if (el && el.parentNode) el.parentNode.removeChild(el)
}

function initStyleByManifest(): void {
  for (const [name, config] of Object.entries(manifest.requiredStyles)) {
    if (STATIC_STYLES[name]) {
      registry.set(name, { cssText: STATIC_STYLES[name] })
    }
  }
}

export const StyleRegistry = {
  getManifest() {
    return manifest
  },

  register(name: string, cssText: string, options: Omit<StyleEntry, 'cssText'> = {}): void {
    registry.set(name, { cssText, ...options })
  },

  unregister(name: string): void {
    registry.delete(name)
  },

  get(name: string): string {
    const entry = registry.get(name)
    return entry ? entry.cssText : ''
  },

  getAll(): Record<string, string> {
    const result: Record<string, string> = {}
    for (const [name, entry] of registry) {
      result[name] = entry.cssText
    }
    return result
  },

  inject(name: string, media = ''): HTMLStyleElement | null {
    const entry = registry.get(name)
    if (!entry) return null
    return injectStyleElement(STYLE_ELEMENT_IDS[name] || `ag-style-${name}`, entry.cssText, media)
  },

  injectAll(): Record<string, HTMLStyleElement | null> {
    const results: Record<string, HTMLStyleElement | null> = {}
    for (const name of registry.keys()) {
      results[name] = this.inject(name)
    }
    return results
  },

  injectPreviewStyles(): void {
    for (const name of manifest.previewStyles) {
      if (registry.has(name)) {
        this.inject(name)
      }
    }
  },

  remove(name: string): void {
    removeStyleElement(STYLE_ELEMENT_IDS[name] || `ag-style-${name}`)
  },

  removeAll(): void {
    for (const name of registry.keys()) {
      this.remove(name)
    }
  },

  getKatexCss(): string { return this.get('katex') },
  getPrismCss(): string { return this.get('prism') },
  getThemeCss(themeName: string): string { return this.get(`theme-${themeName}`) },
  getExportCss(): string { return this.get('export') },
  getGithubMarkdownCss(): string { return this.get('github-markdown') },
  getFooterHeaderCss(): string { return this.get('footer-header') },

  has(name: string): boolean { return registry.has(name) },

  validate(): { ok: boolean; missing: string[] } {
    const missing: string[] = []
    for (const name of Object.keys(manifest.requiredStyles)) {
      if (!registry.has(name)) {
        missing.push(name)
      }
    }
    return { ok: missing.length === 0, missing }
  }
}

initStyleByManifest()

export default StyleRegistry
