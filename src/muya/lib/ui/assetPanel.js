import { scanImageResources, convertToRelativePath } from '../utils/assetScanner'
import { ipcRenderer } from 'electron'

const CATEGORY_CONFIG = [
  { key: 'local', label: 'Local Images', icon: '📁' },
  { key: 'missing', label: 'Missing Images', icon: '❌' },
  { key: 'external', label: 'External Images', icon: '🔗' },
  { key: 'data', label: 'Embedded Images', icon: '⚡' },
  { key: 'unused', label: 'Unused Images', icon: '📄' }
]

class AssetPanel {
  static pluginName = 'assetPanel'

  constructor(muya) {
    this.muya = muya
    this.panel = null
    this.isOpen = false
    this.scanResult = null
    this.expandedCategories = new Set(['local'])
    this._boundToggle = this.toggle.bind(this)
    this._boundHandleIpc = this._handleIpcMessage.bind(this)
    this._boundHandleChange = this._handleContentChange.bind(this)

    this._injectStyles()

    window.addEventListener('message', this._boundHandleIpc)

    muya.on('change', this._boundHandleChange)
  }

  _injectStyles() {
    if (document.getElementById('ag-asset-panel-style')) return

    const style = document.createElement('style')
    style.id = 'ag-asset-panel-style'
    style.textContent = `
      .ag-asset-panel {
        position: fixed;
        top: 0;
        right: 0;
        width: 320px;
        height: 100vh;
        background: var(--editorBgColor, #fff);
        border-left: 1px solid var(--borderColor, #e0e0e0);
        z-index: 10000;
        display: flex;
        flex-direction: column;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        color: var(--editorColor, #333);
        box-shadow: -4px 0 16px rgba(0,0,0,0.08);
        animation: ag-asset-slide-in 0.2s ease-out;
        overflow: hidden;
      }

      @keyframes ag-asset-slide-in {
        from { transform: translateX(100%); opacity: 0; }
        to { transform: translateX(0); opacity: 1; }
      }

      .ag-asset-panel-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        padding: 16px 16px 12px;
        border-bottom: 1px solid var(--borderColor, #e0e0e0);
        flex-shrink: 0;
      }

      .ag-asset-panel-title {
        font-size: 15px;
        font-weight: 600;
        color: var(--editorColor80, #333);
      }

      .ag-asset-panel-actions {
        display: flex;
        gap: 4px;
      }

      .ag-asset-panel-btn {
        background: none;
        border: 1px solid var(--borderColor, #d0d0d0);
        border-radius: 4px;
        cursor: pointer;
        padding: 4px 10px;
        font-size: 12px;
        color: var(--editorColor50, #666);
        transition: all 0.15s;
      }

      .ag-asset-panel-btn:hover {
        background: var(--editorColor04, #f0f0f0);
        color: var(--editorColor, #333);
      }

      .ag-asset-panel-btn.primary {
        background: var(--themeColor, #4a90d9);
        color: #fff;
        border-color: var(--themeColor, #4a90d9);
      }

      .ag-asset-panel-btn.primary:hover {
        opacity: 0.9;
      }

      .ag-asset-panel-btn:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }

      .ag-asset-panel-close {
        background: none;
        border: none;
        font-size: 18px;
        cursor: pointer;
        color: var(--editorColor50, #666);
        padding: 0 4px;
        line-height: 1;
      }

      .ag-asset-panel-close:hover {
        color: var(--editorColor, #333);
      }

      .ag-asset-panel-body {
        flex: 1;
        overflow-y: auto;
        padding: 8px 0;
      }

      .ag-asset-category {
        margin-bottom: 4px;
      }

      .ag-asset-category-header {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 16px;
        cursor: pointer;
        user-select: none;
        transition: background 0.15s;
      }

      .ag-asset-category-header:hover {
        background: var(--editorColor04, #f0f0f0);
      }

      .ag-asset-category-icon {
        font-size: 13px;
        flex-shrink: 0;
      }

      .ag-asset-category-label {
        flex: 1;
        font-weight: 500;
        font-size: 13px;
      }

      .ag-asset-category-count {
        font-size: 11px;
        color: var(--editorColor30, #999);
        background: var(--editorColor04, #f0f0f0);
        padding: 1px 6px;
        border-radius: 8px;
      }

      .ag-asset-category-toggle {
        font-size: 11px;
        color: var(--editorColor30, #999);
        width: 14px;
        text-align: center;
      }

      .ag-asset-category-items {
        padding: 0 0 0 16px;
      }

      .ag-asset-item {
        padding: 6px 12px 6px 16px;
        cursor: pointer;
        border-left: 2px solid transparent;
        transition: all 0.1s;
        position: relative;
      }

      .ag-asset-item:hover {
        background: var(--editorColor04, #f0f0f0);
        border-left-color: var(--themeColor, #4a90d9);
      }

      .ag-asset-item.is-unused {
        opacity: 0.65;
        cursor: default;
      }

      .ag-asset-item.is-unused:hover {
        border-left-color: transparent;
      }

      .ag-asset-item-name {
        font-size: 12px;
        font-weight: 500;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .ag-asset-item-path {
        font-size: 11px;
        color: var(--editorColor30, #999);
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        margin-top: 2px;
      }

      .ag-asset-item-badges {
        display: flex;
        gap: 4px;
        margin-top: 3px;
      }

      .ag-asset-badge {
        font-size: 10px;
        padding: 0 5px;
        border-radius: 2px;
        line-height: 16px;
      }

      .ag-asset-badge.absolute {
        background: #e8e8e8;
        color: #666;
      }

      .ag-asset-badge.missing {
        background: #fee;
        color: #c00;
      }

      .ag-asset-badge.external {
        background: #e8f4f8;
        color: #06c;
      }

      .ag-asset-panel-footer {
        padding: 12px 16px;
        border-top: 1px solid var(--borderColor, #e0e0e0);
        flex-shrink: 0;
      }

      .ag-asset-panel-empty {
        padding: 40px 20px;
        text-align: center;
        color: var(--editorColor30, #999);
        font-size: 13px;
      }

      .ag-asset-panel-loading {
        padding: 40px 20px;
        text-align: center;
        color: var(--editorColor30, #999);
        font-size: 13px;
      }

      .ag-asset-panel-loading::after {
        content: '';
        display: inline-block;
        width: 14px;
        height: 14px;
        border: 2px solid var(--editorColor10, #ddd);
        border-top-color: var(--themeColor, #4a90d9);
        border-radius: 50%;
        animation: ag-asset-spin 0.6s linear infinite;
        margin-left: 6px;
        vertical-align: middle;
      }

      @keyframes ag-asset-spin {
        to { transform: rotate(360deg); }
      }
    `
    document.head.appendChild(style)
  }

  _handleIpcMessage(event) {
    if (event.data?.channel === 'mt::toggle-asset-panel') {
      this.toggle()
    }
  }

  _handleContentChange() {
    if (this.isOpen) {
      clearTimeout(this._refreshTimer)
      this._refreshTimer = setTimeout(() => this.refresh(), 800)
    }
  }

  toggle() {
    if (this.isOpen) {
      this.close()
    } else {
      this.open()
    }
  }

  open() {
    if (this.isOpen) return
    this.isOpen = true
    this._createPanel()
    document.body.appendChild(this.panel)
    this.refresh()
  }

  close() {
    if (!this.isOpen) return
    this.isOpen = false
    if (this.panel) {
      this.panel.remove()
      this.panel = null
    }
    this.scanResult = null
  }

  _createPanel() {
    this.panel = document.createElement('div')
    this.panel.className = 'ag-asset-panel'
    this._renderPanel()
  }

  _renderPanel() {
    if (!this.panel) return

    const header = `
      <div class="ag-asset-panel-header">
        <span class="ag-asset-panel-title">Assets</span>
        <div class="ag-asset-panel-actions">
          <button class="ag-asset-panel-btn" data-action="refresh">↻ Refresh</button>
          <button class="ag-asset-panel-btn" data-action="close">✕</button>
        </div>
      </div>
    `

    let bodyContent = ''

    if (this._isLoading) {
      bodyContent = '<div class="ag-asset-panel-loading">Scanning...</div>'
    } else if (!this.scanResult || this._getTotalCount() === 0) {
      bodyContent = '<div class="ag-asset-panel-empty">No image resources found</div>'
    } else {
      bodyContent = this._renderCategories()
    }

    const absoluteLocalCount = this._getAbsoluteLocalCount()
    const footer = absoluteLocalCount > 0
      ? `
        <div class="ag-asset-panel-footer">
          <button class="ag-asset-panel-btn primary" style="width:100%" data-action="convert" ${this._isLoading ? 'disabled' : ''}>
            Convert to Relative Paths (${absoluteLocalCount})
          </button>
        </div>
      `
      : ''

    this.panel.innerHTML = header + '<div class="ag-asset-panel-body">' + bodyContent + '</div>' + footer

    this.panel.onclick = (e) => {
      const target = e.target
      const action = target.closest('[data-action]')
      if (action) {
        const actionName = action.getAttribute('data-action')
        if (actionName === 'refresh') this.refresh()
        else if (actionName === 'close') this.close()
        else if (actionName === 'convert') this._handleConvert()
        return
      }

      const categoryHeader = target.closest('.ag-asset-category-header')
      if (categoryHeader) {
        const key = categoryHeader.getAttribute('data-category')
        this._toggleCategory(key)
        return
      }

      const item = target.closest('.ag-asset-item')
      if (item) {
        const idx = parseInt(item.getAttribute('data-index'), 10)
        const category = item.getAttribute('data-category')
        this._handleItemClick(idx, category)
      }
    }
  }

  _renderCategories() {
    let html = ''
    for (const config of CATEGORY_CONFIG) {
      const images = this._getImagesByCategory(config.key)
      if (images.length === 0) continue

      const isExpanded = this.expandedCategories.has(config.key)
      html += `
        <div class="ag-asset-category">
          <div class="ag-asset-category-header" data-category="${config.key}">
            <span class="ag-asset-category-icon">${config.icon}</span>
            <span class="ag-asset-category-label">${config.label}</span>
            <span class="ag-asset-category-count">${images.length}</span>
            <span class="ag-asset-category-toggle">${isExpanded ? '−' : '+'}</span>
          </div>
          ${isExpanded ? this._renderCategoryItems(config.key, images) : ''}
        </div>
      `
    }
    return html
  }

  _renderCategoryItems(category, images) {
    let html = '<div class="ag-asset-category-items">'
    for (let i = 0; i < images.length; i++) {
      const img = images[i]
      const displayName = img.alt || img.src.split('/').pop() || img.src
      const displayPath = category === 'unused' ? img.absolutePath : img.src
      const isUnused = category === 'unused'

      let badges = ''
      if (img.isAbsolute && category === 'local') {
        badges += '<span class="ag-asset-badge absolute">ABS</span>'
      }
      if (category === 'missing') {
        badges += '<span class="ag-asset-badge missing">MISS</span>'
      }
      if (category === 'external') {
        badges += '<span class="ag-asset-badge external">EXT</span>'
      }

      html += `
        <div class="ag-asset-item ${isUnused ? 'is-unused' : ''}" data-index="${i}" data-category="${category}">
          <div class="ag-asset-item-name">${this._escapeHtml(displayName)}</div>
          <div class="ag-asset-item-path">${this._escapeHtml(displayPath)}</div>
          ${badges ? '<div class="ag-asset-item-badges">' + badges + '</div>' : ''}
        </div>
      `
    }
    html += '</div>'
    return html
  }

  _escapeHtml(str) {
    const div = document.createElement('div')
    div.textContent = str
    return div.innerHTML
  }

  _toggleCategory(key) {
    if (this.expandedCategories.has(key)) {
      this.expandedCategories.delete(key)
    } else {
      this.expandedCategories.add(key)
    }
    this._renderPanel()
  }

  _getImagesByCategory(category) {
    if (!this.scanResult) return []
    switch (category) {
      case 'local': return this.scanResult.localImages
      case 'missing': return this.scanResult.missingImages
      case 'external': return this.scanResult.externalImages
      case 'data': return this.scanResult.dataImages
      case 'unused': return this.scanResult.unusedImages
      default: return []
    }
  }

  _getTotalCount() {
    if (!this.scanResult) return 0
    return this.scanResult.images.length + this.scanResult.unusedImages.length
  }

  _getAbsoluteLocalCount() {
    if (!this.scanResult) return 0
    return this.scanResult.images.filter(img => img.category === 'local' && img.isAbsolute).length
  }

  async refresh() {
    if (!this.muya || this._isLoading) return

    this._isLoading = true
    this._renderPanel()

    try {
      const baseDir = window.DIRNAME || null
      const filePath = null

      const muyaResult = this.muya.scanImageAssets({
        baseDirectory: baseDir,
        markdownPath: filePath
      })

      let fileExistenceMap = {}
      let unusedImages = []

      if (muyaResult.usedImagePaths.length > 0 || baseDir) {
        try {
          const ipcResult = await ipcRenderer.invoke(
            'asset-panel:scan-assets',
            muyaResult.usedImagePaths,
            baseDir
          )
          fileExistenceMap = ipcResult.fileExistenceMap
          unusedImages = ipcResult.unusedImages
        } catch (err) {
          console.warn('[AssetPanel] IPC scan failed, using local results:', err)
        }
      }

      const finalResult = this.muya.scanImageAssets({
        baseDirectory: baseDir,
        markdownPath: filePath,
        fileExistenceMap
      })

      const unusedWithCategory = unusedImages.map(img => ({
        id: `unused_${img.absolutePath}`,
        alt: '',
        src: img.relativePath,
        originalSrc: img.relativePath,
        title: '',
        absolutePath: img.absolutePath,
        category: 'unused',
        line: -1,
        column: -1,
        raw: '',
        isAbsolute: false,
        resolvedSrc: img.absolutePath
      }))

      this.scanResult = {
        ...finalResult,
        unusedImages: unusedWithCategory,
        images: [...finalResult.images, ...unusedWithCategory]
      }
    } catch (err) {
      console.error('[AssetPanel] Refresh error:', err)
    } finally {
      this._isLoading = false
      this._renderPanel()
    }
  }

  _handleItemClick(index, category) {
    if (category === 'unused') return

    const images = this._getImagesByCategory(category)
    const image = images[index]
    if (!image) return

    this.muya.locateImage(image)
  }

  _handleConvert() {
    if (!this.scanResult) return

    const imagesToConvert = this.scanResult.images.filter(
      img => img.category === 'local' && img.isAbsolute
    )

    if (imagesToConvert.length === 0) return

    const baseDir = window.DIRNAME
    if (!baseDir) return

    this.muya.convertImagePathsToRelative(imagesToConvert, baseDir)

    setTimeout(() => this.refresh(), 300)
  }

  destroy() {
    this.close()
    window.removeEventListener('message', this._boundHandleIpc)
    if (this.muya) {
      this.muya.off('change', this._boundHandleChange)
    }
    clearTimeout(this._refreshTimer)

    const style = document.getElementById('ag-asset-panel-style')
    if (style) style.remove()
  }
}

export default AssetPanel
