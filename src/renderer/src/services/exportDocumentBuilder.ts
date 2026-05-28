import { EXPORT_DOMPURIFY_CONFIG } from 'muya/lib/config'
import { sanitize } from 'muya/lib/utils'
import githubMarkdownCss from 'github-markdown-css/github-markdown.css?inline'
import exportStyle from 'muya/lib/assets/styles/exportStyle.css?inline'
import highlightCss from 'prismjs/themes/prism.css?inline'
import katexCss from 'katex/dist/katex.css?inline'
import footerHeaderCss from 'muya/lib/assets/styles/headerFooterStyle.css?inline'

const MARKDOWN_BODY_STYLE = `
    .markdown-body {
      font-family: -apple-system,Segoe UI,Helvetica,Arial,sans-serif,Apple Color Emoji,Segoe UI Emoji;
      box-sizing: border-box;
      min-width: 200px;
      max-width: 980px;
      margin: 0 auto;
      padding: 45px;
    }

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

const HF_TABLE_START = '<table class="page-container">'
const HF_TABLE_END = '</table>'
const HF_TABLE_FOOTER = `<tfoot class="page-footer-fake"><tr><td>
  <div class="hf-container">
    &nbsp;
  </div>
</td></tr></tfoot>`

const createTableBody = (html: string) => {
  return `<tbody><tr><td>
  <div class="main-container">
    ${createMarkdownArticle(html)}
  </div>
</td></tr></tbody>`
}

const createTableHeader = (options: ExportDocumentOptions) => {
  const { header, headerFooterStyled } = options
  if (!header) return ''
  const { type, left, center, right } = header
  let headerClass = type === 1 ? 'single' : ''
  headerClass += getHeaderFooterStyledClass(headerFooterStyled)
  return `<thead class="page-header ${headerClass}"><tr><th>
  <div class="hf-container">
    <div class="header-content-left">${left}</div>
    <div class="header-content">${center}</div>
    <div class="header-content-right">${right}</div>
  </div>
</th></tr></thead>`
}

const createRealFooter = (options: ExportDocumentOptions) => {
  const { footer, headerFooterStyled } = options
  if (!footer) return ''
  const { type, left, center, right } = footer
  let footerClass = type === 1 ? 'single' : ''
  footerClass += getHeaderFooterStyledClass(headerFooterStyled)
  return `<div class="page-footer ${footerClass}">
  <div class="hf-container">
    <div class="footer-content-left">${left}</div>
    <div class="footer-content">${center}</div>
    <div class="footer-content-right">${right}</div>
  </div>
</div>`
}

const createMarkdownArticle = (html: string) => {
  return `<article class="markdown-body">${html}</article>`
}

const getHeaderFooterStyledClass = (value?: boolean) => {
  if (value === undefined) {
    return ''
  }
  return !value ? ' simple' : ' styled'
}

export interface ExportDocumentOptions {
  title?: string
  printOptimization?: boolean
  header?: { type: number; left: string; center: string; right: string } | null
  footer?: { type: number; left: string; center: string; right: string } | null
  headerFooterStyled?: boolean | undefined
  extraCss?: string
}

export interface ExportResourceContext {
  hasMath: boolean
  hasMermaid: boolean
  hasDiagram: boolean
  hasCodeHighlight: boolean
}

class ExportDocumentBuilder {
  collectStyles(resourceContext: ExportResourceContext, options: ExportDocumentOptions = {}): string[] {
    const { printOptimization = false } = options
    const styles: string[] = []

    styles.push(githubMarkdownCss)
    styles.push(MARKDOWN_BODY_STYLE)

    if (resourceContext.hasCodeHighlight) {
      if (printOptimization) {
        styles.push(`@media print { ${highlightCss} }`)
      } else {
        styles.push(highlightCss)
      }
    }

    if (resourceContext.hasMath) {
      styles.push(katexCss)
    }

    styles.push(exportStyle)

    if (options.header || options.footer) {
      styles.push(footerHeaderCss)
    }

    return styles
  }

  prepareBodyHtml(html: string, options: ExportDocumentOptions = {}): string {
    const { header, footer } = options
    const appendHeaderFooter = !!header || !!footer

    if (!appendHeaderFooter) {
      return createMarkdownArticle(html)
    }

    let output = HF_TABLE_START
    if (header) {
      output += createTableHeader(options)
    }
    if (footer) {
      output += HF_TABLE_FOOTER
      output = createRealFooter(options) + output
    }
    output = output + createTableBody(html) + HF_TABLE_END
    return sanitize(output, EXPORT_DOMPURIFY_CONFIG, false)
  }

  build(contentHtml: string, resourceContext: ExportResourceContext, options: ExportDocumentOptions = {}): string {
    const styles = this.collectStyles(resourceContext, options)
    const bodyHtml = this.prepareBodyHtml(contentHtml, options)
    const title = sanitize(options.title || '', EXPORT_DOMPURIFY_CONFIG, true)

    let styleTags = styles.map(css => `  <style>\n  ${css}\n  </style>`).join('\n')

    if (options.extraCss) {
      styleTags += `\n  <style>${options.extraCss}</style>`
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
${styleTags}
</head>
<body>
  ${bodyHtml}
</body>
</html>`
  }
}

export default ExportDocumentBuilder
