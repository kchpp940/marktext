import manifest from '@/../common/styleManifest.json'
import StyleRegistry from './styleRegistry'

const KATEX_FONT_CACHE = new Map<string, string>()

async function loadFileAsBase64(url: string): Promise<string> {
  if (KATEX_FONT_CACHE.has(url)) {
    return KATEX_FONT_CACHE.get(url)!
  }
  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('GET', url, true)
    xhr.responseType = 'blob'
    xhr.onload = () => {
      if (xhr.status === 200 || xhr.status === 0) {
        const reader = new FileReader()
        reader.onloadend = () => {
          const result = reader.result as string
          KATEX_FONT_CACHE.set(url, result)
          resolve(result)
        }
        reader.onerror = reject
        reader.readAsDataURL(xhr.response)
      } else {
        reject(new Error(`Failed to load ${url}: ${xhr.status}`))
      }
    }
    xhr.onerror = reject
    xhr.send()
  })
}

async function inlineFontsInCss(cssText: string, baseUrl: string): Promise<string> {
  const fontUrlRegex = /url\(['"]?([^'")\s]+)['"]?\)/g
  const matches = [...cssText.matchAll(fontUrlRegex)]
  if (matches.length === 0) return cssText
  let result = cssText
  for (const match of matches) {
    const [fullMatch, fontUrl] = match
    if (fontUrl.startsWith('data:') || fontUrl.startsWith('http')) continue
    try {
      const resolvedUrl = baseUrl ? new URL(fontUrl, baseUrl).href : fontUrl
      const dataUrl = await loadFileAsBase64(resolvedUrl)
      result = result.replace(fullMatch, `url(${dataUrl})`)
    } catch (_) {
    }
  }
  return result
}

async function getKatexCssWithInlineFonts(): Promise<string> {
  let katexCss = StyleRegistry.getKatexCss()
  if (manifest.fonts.katex?.inlineInExport) {
    try {
      katexCss = await inlineFontsInCss(katexCss, 'katex://dist/')
    } catch (_) {
    }
  }
  return katexCss
}

function getPrismCssForExport(printOptimization: boolean): string {
  const prismCss = StyleRegistry.getPrismCss()
  if (printOptimization) {
    return `@media print { ${prismCss} }`
  }
  return prismCss
}

function buildLayoutCss(isPrint: boolean): string {
  return `
    .markdown-body {
      font-family: -apple-system,Segoe UI,Helvetica,Arial,sans-serif,Apple Color Emoji,Segoe UI Emoji;
      box-sizing: border-box;
      min-width: 200px;
      max-width: 980px;
      margin: 0 auto;
      padding: 45px;
    }

    ${isPrint ? '' : `
    @media not print {
      .markdown-body {
        padding: 45px;
      }

      @media (max-width: 767px) {
        .markdown-body {
          padding: 15px;
        }
      }
    }
    `}

    .hf-container {
      color: #24292e;
      line-height: 1.3;
    }

    .markdown-body .highlight pre,
    .markdown-body pre {
      white-space: pre-wrap;
    }
    .markdown-body table {
      display: table;
    }
    .markdown-body img[data-align="center"] {
      display: block;
      margin: 0 auto;
    }
    .markdown-body img[data-align="right"] {
      display: block;
      margin: 0 0 0 auto;
    }
    .markdown-body li.task-list-item {
      list-style-type: none;
    }
    .markdown-body li > [type=checkbox] {
      margin: 0 0 0 -1.3em;
    }
    .markdown-body input[type="checkbox"] ~ p {
      margin-top: 0;
      display: inline-block;
    }
    .markdown-body ol ol,
    .markdown-body ul ol {
      list-style-type: decimal;
    }
    .markdown-body ol ol ol,
    .markdown-body ol ul ol,
    .markdown-body ul ol ol,
    .markdown-body ul ul ol {
      list-style-type: decimal;
    }
  `
}

export interface BuildExportStylesOptions {
  printOptimization?: boolean
  includeKatex?: boolean
  includePrism?: boolean
  extraCss?: string
}

export interface ExportStyles {
  githubMarkdown: string
  layout: string
  export: string
  extra: string
  prism?: string
  katex?: string
}

export const ExportStyleBuilder = {
  async buildExportStyles(options: BuildExportStylesOptions = {}): Promise<ExportStyles> {
    const {
      printOptimization = false,
      includeKatex = true,
      includePrism = true,
      extraCss = ''
    } = options
    const styles: ExportStyles = {
      githubMarkdown: StyleRegistry.getGithubMarkdownCss(),
      layout: buildLayoutCss(printOptimization),
      export: StyleRegistry.getExportCss(),
      extra: extraCss
    }
    if (includePrism) {
      styles.prism = getPrismCssForExport(printOptimization)
    }
    if (includeKatex) {
      styles.katex = await getKatexCssWithInlineFonts()
    }
    return styles
  },

  async buildStyleTags(options: BuildExportStylesOptions = {}): Promise<string> {
    const styles = await this.buildExportStyles(options)
    let tags = ''
    if (styles.githubMarkdown) tags += `<style>\n${styles.githubMarkdown}\n</style>\n`
    if (styles.prism) tags += `<style>\n${styles.prism}\n</style>\n`
    if (styles.katex) tags += `<style>\n${styles.katex}\n</style>\n`
    if (styles.layout) tags += `<style>\n${styles.layout}\n</style>\n`
    if (styles.export) tags += `<style>\n${styles.export}\n</style>\n`
    if (styles.extra) tags += `<style>\n${styles.extra}\n</style>\n`
    return tags
  },

  getMermaidThemeCss(theme = 'default'): string {
    const validTheme = Object.hasOwnProperty.call(manifest.mermaidThemes, theme) ? theme : 'default'
    const themeConfigs: Record<string, string> = {
      default: `.mermaid { background: white; }`,
      dark: `.mermaid { background: #1a1a1a; }`,
      forest: `.mermaid { background: #f0fff4; }`,
      neutral: `.mermaid { background: #f5f5f5; }`
    }
    return themeConfigs[validTheme] || themeConfigs.default
  },

  getManifest() {
    return manifest
  },

  clearFontCache(): void {
    KATEX_FONT_CACHE.clear()
  }
}

export default ExportStyleBuilder
