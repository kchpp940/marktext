import { getImageInfo } from 'muya/lib/utils'
import type { ExportPreset } from 'common/exportPreset/types'

class MarkdownPrint {
  private container: HTMLElement | null = null
  private _preset: ExportPreset | null = null

  setPreset(preset: ExportPreset | null): void {
    this._preset = preset
  }

  get activePreset(): ExportPreset | null {
    return this._preset
  }

  renderMarkdown(html: string, renderStatic?: boolean): void {
    this.clearup()
    const printContainer = document.createElement('article')
    printContainer.classList.add('print-container')
    this.container = printContainer
    printContainer.innerHTML = html

    if (this._preset) {
      const { pageMargin, theme, extraCss } = this._preset
      if (pageMargin) {
        printContainer.style.marginTop = `${pageMargin.top}mm`
        printContainer.style.marginRight = `${pageMargin.right}mm`
        printContainer.style.marginBottom = `${pageMargin.bottom}mm`
        printContainer.style.marginLeft = `${pageMargin.left}mm`
      }
      if (theme === 'dark') {
        printContainer.classList.add('dark-theme')
      }
      if (extraCss) {
        const styleEl = document.createElement('style')
        styleEl.textContent = extraCss
        printContainer.prepend(styleEl)
      }
    }

    if (renderStatic) {
      const shouldEmbed = !this._preset || this._preset.embedImages !== false
      const images = printContainer.getElementsByTagName('img')
      for (const image of Array.from(images)) {
        const rawSrc = image.getAttribute('src') ?? ''
        if (shouldEmbed) {
          image.src = getImageInfo(rawSrc).src
        }
      }
    }

    document.body.appendChild(printContainer)
  }

  clearup(): void {
    if (this.container) {
      this.container.remove()
    }
  }
}

export default MarkdownPrint
