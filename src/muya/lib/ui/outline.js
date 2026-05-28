import { BLOCK_TYPES } from '../index'

const ICONS = {
  heading: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M3 4h2v16H3V4zm8 8h4v4h4v-4h4V8h-4V4h-4v4H7v4h4v4zm0-4h4v4h-4V8z"/></svg>',
  code: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/></svg>',
  mermaid: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.18L19.82 8 12 11.82 4.18 8 12 4.18zM4 9.8L11 13.3v5.5l-7-3.5V9.8zm9 9V13.3l7-3.5v5.5l-7 3.5z"/></svg>',
  table: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M3 3v18h18V3H3zm8 14H5v-4h6v4zm0-6H5V7h6v4zm8 6h-6v-4h6v4zm0-6h-6V7h6v4z"/></svg>',
  math: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-7 3c1.93 0 3.5 1.57 3.5 3.5 0 1.58-1.06 2.9-2.5 3.32V15h-2v-2.18c-1.44-.42-2.5-1.74-2.5-3.32C8.5 7.57 10.07 6 12 6zm0 2c-.83 0-1.5.67-1.5 1.5S11.17 11 12 11s1.5-.67 1.5-1.5S12.83 8 12 8zm-4 9h8v2H8v-2z"/></svg>',
  image: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>',
  collapse: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>',
  expand: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M16.59 15.41L12 10.83l-4.59 4.58L6 14l6-6 6 6-1.41 1.41z"/></svg>'
}

const TYPE_LABELS = {
  heading: 'Headings',
  code: 'Code Blocks',
  mermaid: 'Mermaid',
  table: 'Tables',
  math: 'Math',
  image: 'Images'
}

const HEADING_COLOR_MAP = {
  1: '#ef4444',
  2: '#f97316',
  3: '#eab308',
  4: '#22c55e',
  5: '#3b82f6',
  6: '#8b5cf6'
}

const TYPE_COLOR_MAP = {
  code: '#6366f1',
  mermaid: '#06b6d4',
  table: '#10b981',
  math: '#f59e0b',
  image: '#ec4899'
}

class Outline {
  static pluginName = 'outline'

  constructor(muya, options = {}) {
    this.muya = muya
    this.options = Object.assign({
      show: true,
      width: 280,
      position: 'right'
    }, options)

    this.container = null
    this.panel = null
    this.treeContainer = null
    this.filterBar = null

    this.isVisible = this.options.show
    this._renderTimer = null
    this._highlightTimer = null

    this.init()
  }

  init() {
    this.createContainer()
    this.bindEvents()
    this.ensureStyles()

    if (this.isVisible) {
      this.show()
    }
  }

  ensureStyles() {
    if (document.getElementById('mu-outline-styles')) return

    const style = document.createElement('style')
    style.id = 'mu-outline-styles'
    style.textContent = `
      .mu-outline-container * { box-sizing: border-box; }
      .mu-outline-tree::-webkit-scrollbar { width: 6px; }
      .mu-outline-tree::-webkit-scrollbar-track { background: transparent; }
      .mu-outline-tree::-webkit-scrollbar-thumb { background: var(--itemBgColor, #d1d5db); border-radius: 3px; }
      .mu-outline-tree::-webkit-scrollbar-thumb:hover { background: var(--sideBarColor, #9ca3af); }
      .mu-outline-item { position: relative; border-radius: 4px; margin: 1px 6px; }
      .mu-outline-item:hover { background: var(--sideBarItemHoverBgColor, #f3f4f6) !important; }
      .mu-outline-item[data-active="true"] { background: var(--sideBarItemHoverBgColor, #f3f4f6) !important; }
      .mu-outline-item[data-active="true"] .mu-outline-label { color: var(--themeColor, #3b82f6) !important; }
      .mu-outline-badge {
        display: inline-flex; align-items: center; justify-content: center;
        min-width: 18px; height: 18px; border-radius: 9px; font-size: 11px;
        font-weight: 600; padding: 0 4px; flex-shrink: 0; margin-left: 6px;
      }
      .mu-outline-line-num {
        font-size: 11px; color: var(--sideBarColor, #9ca3af); opacity: 0.6;
        flex-shrink: 0; margin-left: auto; padding-left: 4px;
      }
      .mu-outline-filter-btn[data-active="false"] { opacity: 0.4; }
      .mu-outline-filter-btn[data-active="true"] { opacity: 1; }
      .mu-outline-item-enter { animation: mu-outline-fade-in 0.15s ease-out; }
      @keyframes mu-outline-fade-in {
        from { opacity: 0; transform: translateX(-8px); }
        to { opacity: 1; transform: translateX(0); }
      }
    `
    document.head.appendChild(style)
  }

  createContainer() {
    const container = document.createElement('div')
    container.className = 'mu-outline-container'
    container.style.cssText = `
      position: absolute;
      top: 0;
      ${this.options.position}: 0;
      width: ${this.options.width}px;
      height: 100%;
      background: var(--sideBarBgColor, #fff);
      border-left: 1px solid var(--itemBgColor, #e5e7eb);
      z-index: 1000;
      display: none;
      flex-direction: column;
      overflow: hidden;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    `

    const header = document.createElement('div')
    header.className = 'mu-outline-header'
    header.style.cssText = `
      padding: 10px 15px;
      font-weight: 600;
      font-size: 14px;
      color: var(--sideBarTitleColor, #374151);
      border-bottom: 1px solid var(--itemBgColor, #e5e7eb);
      display: flex;
      justify-content: space-between;
      align-items: center;
      user-select: none;
    `
    header.innerHTML = `
      <span>Outline</span>
      <span class="mu-outline-close" style="cursor: pointer; opacity: 0.5; font-size: 18px; line-height: 1; transition: opacity 0.2s;">✕</span>
    `
    header.querySelector('.mu-outline-close').addEventListener('mouseenter', function () {
      this.style.opacity = '1'
    })
    header.querySelector('.mu-outline-close').addEventListener('mouseleave', function () {
      this.style.opacity = '0.5'
    })

    this.filterBar = document.createElement('div')
    this.filterBar.className = 'mu-outline-filter-bar'
    this.filterBar.style.cssText = `
      display: flex;
      align-items: center;
      padding: 6px 10px;
      gap: 2px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--itemBgColor, #e5e7eb);
      user-select: none;
    `

    this._createFilterButtons()

    this.treeContainer = document.createElement('div')
    this.treeContainer.className = 'mu-outline-tree'
    this.treeContainer.style.cssText = `
      flex: 1;
      overflow-y: auto;
      padding: 4px 0;
    `

    container.appendChild(header)
    container.appendChild(this.filterBar)
    container.appendChild(this.treeContainer)

    const parent = this.muya.container.parentElement
    if (parent) {
      parent.style.position = 'relative'
      parent.appendChild(container)
    }

    this.container = container
    this.panel = container

    header.querySelector('.mu-outline-close').addEventListener('click', () => this.hide())
  }

  _createFilterButtons() {
    Object.values(BLOCK_TYPES).forEach((type) => {
      const btn = document.createElement('span')
      btn.className = 'mu-outline-filter-btn'
      btn.dataset.type = type
      btn.dataset.active = 'true'
      btn.title = TYPE_LABELS[type]
      btn.style.cssText = `
        width: 26px;
        height: 26px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        border-radius: 4px;
        color: ${TYPE_COLOR_MAP[type] || 'var(--themeColor, #3b82f6)'};
        background: var(--sideBarItemHoverBgColor, #f3f4f6);
        transition: all 0.15s;
      `
      btn.innerHTML = ICONS[type]
      btn.addEventListener('click', () => this.toggleFilter(type))
      btn.addEventListener('mouseenter', function () {
        if (this.dataset.active === 'true') return
        this.style.opacity = '0.7'
      })
      btn.addEventListener('mouseleave', function () {
        if (this.dataset.active === 'true') return
        this.style.opacity = ''
      })
      this.filterBar.appendChild(btn)
    })

    const divider = document.createElement('span')
    divider.style.cssText = `
      width: 1px;
      height: 18px;
      background: var(--itemBgColor, #e5e7eb);
      margin: 0 4px;
      flex-shrink: 0;
    `
    this.filterBar.appendChild(divider)

    const collapseBtn = document.createElement('span')
    collapseBtn.className = 'mu-outline-filter-btn'
    collapseBtn.title = 'Collapse All'
    collapseBtn.style.cssText = `
      width: 26px;
      height: 26px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      border-radius: 4px;
      color: var(--sideBarColor, #6b7280);
      transition: all 0.15s;
    `
    collapseBtn.innerHTML = ICONS.collapse
    collapseBtn.addEventListener('click', () => this.collapseAll())
    collapseBtn.addEventListener('mouseenter', function () {
      this.style.background = 'var(--sideBarItemHoverBgColor, #f3f4f6)'
    })
    collapseBtn.addEventListener('mouseleave', function () {
      this.style.background = 'transparent'
    })
    this.filterBar.appendChild(collapseBtn)

    const expandBtn = document.createElement('span')
    expandBtn.className = 'mu-outline-filter-btn'
    expandBtn.title = 'Expand All'
    expandBtn.style.cssText = `
      width: 26px;
      height: 26px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      border-radius: 4px;
      color: var(--sideBarColor, #6b7280);
      transition: all 0.15s;
    `
    expandBtn.innerHTML = ICONS.expand
    expandBtn.addEventListener('click', () => this.expandAll())
    expandBtn.addEventListener('mouseenter', function () {
      this.style.background = 'var(--sideBarItemHoverBgColor, #f3f4f6)'
    })
    expandBtn.addEventListener('mouseleave', function () {
      this.style.background = 'transparent'
    })
    this.filterBar.appendChild(expandBtn)

    this.updateFilterButtons()
  }

  bindEvents() {
    const { eventCenter } = this.muya

    eventCenter.subscribe('change', this.handleChange)
    eventCenter.subscribe('selectionChange', this.handleSelectionChange)
    eventCenter.subscribe('scroll', this.handleScroll)
    eventCenter.subscribe('sourceCodeModeChange', this.handleModeChange)
    eventCenter.subscribe('outlineLocate', this.handleOutlineLocate)
  }

  handleChange = (data) => {
    this.scheduleRender()

    if (data && data.tocChange && data.tocChange.changed) {
      const slug = this.muya.getPersistentCurrentSlug()
      if (slug) {
        setTimeout(() => {
          this.highlightCurrent(slug)
          this.scrollToOutlineItem(slug)
        }, 50)
      }
    }
  }

  handleSelectionChange = () => {
    this.scheduleHighlight()
  }

  handleScroll = () => {
    this.scheduleHighlight()
  }

  handleModeChange = (data) => {
    this.scheduleRender()

    const slug = data.persistentSlug || data.currentSlug
    if (slug) {
      setTimeout(() => {
        this.highlightCurrent(slug)
        this.scrollToOutlineItem(slug)
      }, 200)
    }
  }

  handleOutlineLocate = (data) => {
    const { slug } = data
    setTimeout(() => {
      this.render()
      setTimeout(() => {
        this.highlightCurrent(slug)
        this.scrollToOutlineItem(slug)
      }, 50)
    }, 0)
  }

  scheduleRender() {
    if (this._renderTimer) {
      clearTimeout(this._renderTimer)
    }
    this._renderTimer = setTimeout(() => {
      this._renderTimer = null
      this.render()
      this.scheduleHighlight()
    }, 80)
  }

  scheduleHighlight() {
    if (this._highlightTimer) {
      clearTimeout(this._highlightTimer)
    }
    this._highlightTimer = setTimeout(() => {
      this._highlightTimer = null
      const slug = this.muya.getPersistentCurrentSlug()
      if (slug) {
        this.highlightCurrent(slug)
      }
    }, 100)
  }

  toggleFilter(type) {
    this.muya.toggleOutlineFilter(type)
    this.updateFilterButtons()
    this.render()

    const slug = this.muya.getPersistentCurrentSlug()
    if (slug) {
      setTimeout(() => {
        this.muya.locateOutlineItem(slug)
      }, 50)
    }
  }

  updateFilterButtons() {
    const activeFilters = this.muya.getOutlineFilters()
    const buttons = this.panel.querySelectorAll('.mu-outline-filter-btn[data-type]')
    buttons.forEach(btn => {
      const type = btn.dataset.type
      const isActive = activeFilters.includes(type)
      btn.dataset.active = isActive ? 'true' : 'false'
      btn.style.background = isActive ? 'var(--sideBarItemHoverBgColor, #f3f4f6)' : 'transparent'
    })
  }

  collapseAll() {
    this.muya.collapseAllOutlineNodes()
    this.render()

    const slug = this.muya.getPersistentCurrentSlug()
    if (slug) {
      setTimeout(() => {
        this.muya.locateOutlineItem(slug)
      }, 50)
    }
  }

  expandAll() {
    this.muya.expandAllOutlineNodes()
    this.render()
  }

  getFilteredToc() {
    return this.muya.getFilteredTOC()
  }

  buildTree(items) {
    const treeData = []
    const stack = []

    for (const item of items) {
      const node = { ...item, children: [] }

      while (stack.length && stack[stack.length - 1].lvl >= node.lvl) {
        stack.pop()
      }

      if (stack.length === 0) {
        treeData.push(node)
      } else {
        stack[stack.length - 1].children.push(node)
      }

      stack.push(node)
    }

    return treeData
  }

  render() {
    if (!this.isVisible) return

    const items = this.getFilteredToc()
    const treeData = this.buildTree(items)

    this.treeContainer.innerHTML = ''

    if (treeData.length === 0) {
      const empty = document.createElement('div')
      empty.style.cssText = `
        padding: 30px 20px;
        text-align: center;
        color: var(--sideBarColor, #6b7280);
        opacity: 0.5;
        font-size: 13px;
      `
      empty.textContent = 'No content to display'
      this.treeContainer.appendChild(empty)
      return
    }

    this.renderTree(treeData, this.treeContainer, 0)
  }

  renderTree(nodes, parent, level) {
    nodes.forEach((node) => {
      const item = document.createElement('div')
      item.className = 'mu-outline-item mu-outline-item-enter'
      item.dataset.slug = node.slug
      item.dataset.type = node.type
      item.dataset.line = node.line !== undefined ? node.line : ''
      item.style.cssText = `
        display: flex;
        align-items: center;
        padding: 5px 10px 5px ${8 + level * 14}px;
        cursor: pointer;
        transition: background 0.15s, color 0.15s;
        font-size: 13px;
        color: var(--sideBarColor, #374151);
        line-height: 1.4;
        min-height: 28px;
      `

      const hasChildren = node.children && node.children.length > 0
      const isCollapsed = this.muya.isOutlineNodeCollapsed(node.slug)

      const arrow = document.createElement('span')
      arrow.className = 'mu-outline-arrow'
      arrow.style.cssText = `
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        margin-right: 2px;
        flex-shrink: 0;
        opacity: ${hasChildren ? '0.5' : '0'};
        transition: transform 0.2s ease;
        transform: ${isCollapsed ? 'rotate(-90deg)' : 'rotate(0)'};
        cursor: ${hasChildren ? 'pointer' : 'default'};
      `
      arrow.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12"><path fill="currentColor" d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>'

      if (hasChildren) {
        arrow.addEventListener('click', (e) => {
          e.stopPropagation()
          this.toggleNode(node.slug)
        })
      }

      const icon = document.createElement('span')
      icon.className = 'mu-outline-icon'
      const typeColor = node.type === 'heading'
        ? (HEADING_COLOR_MAP[node.lvl] || 'var(--themeColor, #3b82f6)')
        : (TYPE_COLOR_MAP[node.type] || 'var(--themeColor, #3b82f6)')
      icon.style.cssText = `
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        margin-right: 5px;
        flex-shrink: 0;
        color: ${typeColor};
      `
      icon.innerHTML = ICONS[node.type] || ICONS.heading

      const label = document.createElement('span')
      label.className = 'mu-outline-label'
      label.textContent = node.content
      const isHeading = node.type === 'heading'
      label.style.cssText = `
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        min-width: 0;
        ${isHeading ? `font-weight: ${node.lvl <= 2 ? '600' : '500'};` : 'font-style: italic; opacity: 0.8;'}
      `

      item.appendChild(arrow)
      item.appendChild(icon)
      item.appendChild(label)

      if (isHeading && node.lvl) {
        const badge = document.createElement('span')
        badge.className = 'mu-outline-badge'
        badge.textContent = `H${node.lvl}`
        badge.style.cssText = `
          background: ${HEADING_COLOR_MAP[node.lvl] || 'var(--themeColor)'}20;
          color: ${HEADING_COLOR_MAP[node.lvl] || 'var(--themeColor)'};
        `
        item.appendChild(badge)
      }

      if (node.line !== undefined && node.line >= 0) {
        const lineNum = document.createElement('span')
        lineNum.className = 'mu-outline-line-num'
        lineNum.textContent = `L${node.line + 1}`
        item.appendChild(lineNum)
      }

      item.addEventListener('click', () => this.jumpTo(node.slug))
      item.addEventListener('dblclick', () => {
        if (hasChildren) {
          this.toggleNode(node.slug)
        }
      })

      parent.appendChild(item)

      if (hasChildren && !isCollapsed) {
        this.renderTree(node.children, parent, level + 1)
      }
    })
  }

  toggleNode(slug) {
    this.muya.toggleOutlineNode(slug)
    this.render()
  }

  jumpTo(slug) {
    this.muya.locateOutlineItem(slug)
  }

  highlightCurrent(slug) {
    if (!this.panel) return

    this._clearAllHighlights()

    let effectiveSlug = slug
    if (!effectiveSlug) {
      effectiveSlug = this.muya.getPersistentCurrentSlug()
    }

    if (!effectiveSlug) return

    let item = this.panel.querySelector(`.mu-outline-item[data-slug="${effectiveSlug}"]`)
    if (!item) {
      effectiveSlug = this.muya.getPersistentCurrentSlug()
      if (effectiveSlug && effectiveSlug !== slug) {
        item = this.panel.querySelector(`.mu-outline-item[data-slug="${effectiveSlug}"]`)
      }
    }

    if (item) {
      item.dataset.active = 'true'
      this.scrollToOutlineItem(effectiveSlug)
    }
  }

  _clearAllHighlights() {
    const items = this.panel.querySelectorAll('.mu-outline-item')
    items.forEach(item => {
      item.dataset.active = 'false'
    })
  }

  scrollToOutlineItem(slug) {
    if (!this.treeContainer) return

    const item = this.treeContainer.querySelector(`.mu-outline-item[data-slug="${slug}"]`)
    if (item) {
      item.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }

  show() {
    this.isVisible = true
    if (this.container) {
      this.container.style.display = 'flex'
    }
    this.render()

    const slug = this.muya.getPersistentCurrentSlug()
    if (slug) {
      setTimeout(() => {
        this.highlightCurrent(slug)
        this.scrollToOutlineItem(slug)
      }, 50)
    }
  }

  hide() {
    this.isVisible = false
    if (this.container) {
      this.container.style.display = 'none'
    }
  }

  toggle() {
    if (this.isVisible) {
      this.hide()
    } else {
      this.show()
    }
  }

  destroy() {
    const { eventCenter } = this.muya
    eventCenter.unsubscribe('change', this.handleChange)
    eventCenter.unsubscribe('selectionChange', this.handleSelectionChange)
    eventCenter.unsubscribe('scroll', this.handleScroll)
    eventCenter.unsubscribe('sourceCodeModeChange', this.handleModeChange)
    eventCenter.unsubscribe('outlineLocate', this.handleOutlineLocate)

    if (this._renderTimer) {
      clearTimeout(this._renderTimer)
      this._renderTimer = null
    }
    if (this._highlightTimer) {
      clearTimeout(this._highlightTimer)
      this._highlightTimer = null
    }

    const styleEl = document.getElementById('mu-outline-styles')
    if (styleEl) styleEl.remove()

    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container)
    }
    this.container = null
    this.panel = null
    this.treeContainer = null
    this.filterBar = null
  }
}

export default Outline
