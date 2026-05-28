import { getImageInfo } from 'muya/lib/utils'

class ExportPreviewManager {
  private _previewContainer: HTMLElement | null = null

  render(html: string, renderStatic: boolean = false): void {
    this.clear()
    const container = document.createElement('article')
    container.classList.add('print-container')
    this._previewContainer = container
    container.innerHTML = html

    if (renderStatic) {
      this._resolveContainerImageSources(container)
    }

    document.body.appendChild(container)
  }

  clear(): void {
    if (this._previewContainer) {
      this._previewContainer.remove()
      this._previewContainer = null
    }
  }

  getContainer(): HTMLElement | null {
    return this._previewContainer
  }

  private _resolveContainerImageSources(container: HTMLElement): void {
    const images = container.getElementsByTagName('img')
    for (const image of Array.from(images)) {
      const rawSrc = image.getAttribute('src') ?? ''
      image.src = getImageInfo(rawSrc).src
    }
  }
}

export default ExportPreviewManager
