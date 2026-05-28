import { CLASS_OR_ID } from '../config'
import { BLOCK_TYPES } from '../index'

const ICONS = {
  heading: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M3 4h2v16H3V4zm8 8h4v4h4v-4h4V8h-4V4h-4v4H7v4h4v4zm0-4h4v4h-4V8z"/></svg>',
  code: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z"/></svg>',
  mermaid: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 2L2 7v10l10 5 10-5V7L12 2zm0 2.18L19.82 8 12 11.82 4.18 8 12 4.18zM4 9.8L11 13.3v5.5l-7-3.5V9.8zm9 9V13.3l7-3.5v5.5l-7 3.5z"/></svg>',
  table: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M3 3h18v18H3V3zm2 2v4h14V5H5zm0 6v4h5v-4H5zm7 0v4h5v-4h-5zm7 0v4h5v-4h-5zM5 17v4h5v-4H5zm7 0v4h5v-4h-5zm7 0v4h5v-4h-5z"/></svg>',
  math: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M18 7l-2 4h2l2.59L13 18H11l8.01 2L10 11H8l-3 7H3l5-12h2l-5 6h2l5-8h2z"/></svg>',
  image: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z"/></svg>',
  collapse: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2v-8h-2v8H4V6h6V4zm10 .41V10h5.59L15 2.41z"/></svg>',
  expand: '<svg viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M10 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V8h-8V4h-2zm2 2v4h4l-4-4zm0 14H4V6h6v4h10v10z"/></svg>'
}

const TYPE_LABELS = {
  heading: 'Headings',
  code: 'Code Blocks',
  mermaid: 'Mermaid',
  table: 'Tables',
  math: 'Math',
  image: 'Images'
}

class Outline {
  static pluginName = 'outline'

  constructor(muya, options = {}) {
    this.muya = muya
    this.options = Object.assign({
      show: true,
      width: 280,
      position: 'right',
      showHeadings: true,
      showCode: true,
      showMermaid: true,
      showTable: true,
      showMath: true,
      showImage: true
    }, options)

    this.container = null
    this.panel = null
    this.treeContainer = null
    this.currentSlug = null
    this.lastCursorKey = null
    this.isVisible = this.options.show
    this.defaultExpandAll = true
    this.collapsedNodes = new Set()

    this.activeFilters = new Set(Object.values(BLOCK_TYPES))

    this.init()
  }

  init() {
    this.createContainer()
    this.bindEvents()
    
    if (this.isVisible) {
      this.show()
    }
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
    `

    const header = document.createElement('div')
    header.className = 'mu-outline-header'
    header.style.cssText = `
      padding: 10px 15px;
      font-weight: 600;
      font-size: 16px;
      color: var(--sideBarTitleColor, #374151);
      border-bottom: 1px solid var(--itemBgColor, #e5e7eb);
      display: flex;
      justify-content: space-between;
      align-items: center;
    `
    header.innerHTML = `
      <span>Outline</span>
      <span class="mu-outline-close" style="cursor: pointer; opacity: 0.6;">×</span>
    `

    const filterBar = document.createElement('div')
    filterBar.className = 'mu-outline-filter-bar'
    filterBar.style.cssText = `
      display: flex;
      align-items: center;
      padding: 8px 12px;
      gap: 4px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--itemBgColor, #e5e7eb);
    `

    Object.entries(BLOCK_TYPES).forEach(([key, type]) => {
      const btn = document.createElement('span')
      btn.className = 'mu-outline-filter-btn'
      btn.dataset.type = type
      btn.title = TYPE_LABELS[type]
      btn.style.cssText = `
        width: 28px;
        height: 28px;
        display: flex;
        align-items: center;
        justify-content: center;
        cursor: pointer;
        border-radius: 4px;
        color: var(--themeColor, #3b82f6);
        opacity: 1;
        transition: all 0.2s;
      `
      btn.innerHTML = ICONS[type]
      btn.addEventListener('click', () => this.toggleFilter(type))
      filterBar.appendChild(btn)
    })

    const divider = document.createElement('span')
    divider.style.cssText = `
      width: 1px;
      height: 20px;
      background: var(--itemBgColor, #e5e7eb);
      margin: 0 4px;
    `
    filterBar.appendChild(divider)

    const collapseBtn = document.createElement('span')
    collapseBtn.className = 'mu-outline-filter-btn'
    collapseBtn.title = 'Collapse All'
    collapseBtn.style.cssText = `
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      border-radius: 4px;
      color: var(--sideBarColor, #6b7280);
      opacity: 0.7;
      transition: all 0.2s;
    `
    collapseBtn.innerHTML = ICONS.collapse
    collapseBtn.addEventListener('click', () => this.collapseAll())
    filterBar.appendChild(collapseBtn)

    const expandBtn = document.createElement('span')
    expandBtn.className = 'mu-outline-filter-btn'
    expandBtn.title = 'Expand All'
    expandBtn.style.cssText = `
      width: 28px;
      height: 28px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      border-radius: 4px;
      color: var(--sideBarColor, #6b7280);
      opacity: 0.7;
      transition: all 0.2s;
    `
    expandBtn.innerHTML = ICONS.expand
    expandBtn.addEventListener('click', () => this.expandAll())
    filterBar.appendChild(expandBtn)

    this.treeContainer = document.createElement('div')
    this.treeContainer.className = 'mu-outline-tree'
    this.treeContainer.style.cssText = `
      flex: 1;
      overflow-y: auto;
      padding: 8px 0;
    `

    container.appendChild(header)
    container.appendChild(filterBar)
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

  bindEvents() {
    const { eventCenter, modeTransitionManager } = this.muya

    eventCenter.subscribe('change', this.handleChange)
    eventCenter.subscribe('selectionChange', this.handleSelectionChange)
    eventCenter.subscribe('scroll', this.handleScroll)
    this._unsubscribeModeChange = modeTransitionManager.on('modeChange', this.handleModeChange)
  }

  handleChange = (data) => {
    if (data.cursor && data.cursor.start) {
      this.lastCursorKey = data.cursor.start.key
    }
    this.render()
  }

  handleSelectionChange = (data) => {
    if (data.cursor && data.cursor.start) {
      const slug = data.cursor.start.key
      this.lastCursorKey = slug
      this.currentSlug = slug
      this.highlightCurrent(slug)
    }
  }

  handleScroll = () => {
    if (this.lastCursorKey) {
      this.highlightCurrent(this.lastCursorKey)
    }
  }

  handleModeChange = (data) => {
    const { snapshot, to } = data
    const cursor = snapshot?.cursor

    if (cursor && cursor.start) {
      this.lastCursorKey = cursor.start.key || cursor.start.muyaIndex
      this.currentSlug = this.lastCursorKey
    }

    if (this.lastCursorKey) {
      setTimeout(() => {
        this.render()
        if (this.lastCursorKey) {
          setTimeout(() => this.highlightCurrent(this.lastCursorKey), 50)
        }
      }, 100)
    }
  }

  toggleFilter(type) {
    if (this.activeFilters.has(type)) {
      if (this.activeFilters.size > 1) {
        this.activeFilters.delete(type)
      }
    } else {
      this.activeFilters.add(type)
    }
    this.updateFilterButtons()
    this.render()
  }

  updateFilterButtons() {
    const buttons = this.panel.querySelectorAll('.mu-outline-filter-btn[data-type]')
    buttons.forEach(btn => {
      const type = btn.dataset.type
      if (this.activeFilters.has(type)) {
        btn.style.color = 'var(--themeColor, #3b82f6)'
        btn.style.opacity = '1'
        btn.style.background = 'var(--sideBarItemHoverBgColor, #f3f4f6)'
      } else {
        btn.style.color = 'var(--sideBarColor, #6b7280)'
        btn.style.opacity = '0.5'
        btn.style.background = 'transparent'
      }
    })
  }

  collapseAll() {
    this.defaultExpandAll = false
    this.collapsedNodes.clear()
    const items = this.getFilteredToc()
    items.forEach(item => {
      if (item.children && item.children.length) {
        this.collapsedNodes.add(item.slug)
      }
    })
    this.render()
  }

  expandAll() {
    this.defaultExpandAll = true
    this.collapsedNodes.clear()
    this.render()
  }

  getFilteredToc() {
    const toc = this.muya.getTOC()
    return toc.filter(item => this.activeFilters.has(item.type))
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
        padding: 20px;
        text-align: center;
        color: var(--sideBarColor, #6b7280);
        opacity: 0.5;
        font-size: 14px;
      `
      empty.textContent = 'No content to display'
      this.treeContainer.appendChild(empty)
      return
    }

    this.renderTree(treeData, this.treeContainer, 0)

    if (this.currentSlug) {
      setTimeout(() => this.highlightCurrent(this.currentSlug), 0)
    }
  }

  renderTree(nodes, parent, level) {
    nodes.forEach(node => {
      const item = document.createElement('div')
      item.className = 'mu-outline-item'
      item.dataset.slug = node.slug
      item.dataset.type = node.type
      item.style.cssText = `
        display: flex;
        align-items: center;
        padding: 6px 12px 6px ${12 + level * 16}px;
        cursor: pointer;
        transition: background 0.2s;
        font-size: 14px;
        color: var(--sideBarColor, #374151);
      `

      const hasChildren = node.children && node.children.length > 0
      const isCollapsed = this.collapsedNodes.has(node.slug)

      const arrow = document.createElement('span')
      arrow.className = 'mu-outline-arrow'
      arrow.style.cssText = `
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 16px;
        height: 16px;
        margin-right: 4px;
        opacity: ${hasChildren ? '0.6' : '0'};
        transition: transform 0.2s;
        transform: ${isCollapsed ? 'rotate(-90deg)' : 'rotate(0)'};
      `
      arrow.innerHTML = hasChildren ? '<svg viewBox="0 0 24 24" width="12" height="12"><path fill="currentColor" d="M8.59 16.59L13.17 12 8.59 7.41 10 6l6 6-6 6-1.41-1.41z"/></svg>' : ''
      
      if (hasChildren) {
        arrow.addEventListener('click', (e) => {
          e.stopPropagation()
          this.toggleNode(node.slug)
        })
      }

      const icon = document.createElement('span')
      icon.className = 'mu-outline-icon'
      icon.style.cssText = `
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 18px;
        height: 18px;
        margin-right: 6px;
        color: var(--themeColor, #3b82f6);
      `
      icon.innerHTML = ICONS[node.type] || ICONS.heading

      const label = document.createElement('span')
      label.className = 'mu-outline-label'
      label.textContent = node.content
      label.style.cssText = `
        flex: 1;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        ${node.type === 'heading' ? 'font-weight: 500;' : 'font-style: italic; opacity: 0.85;'}
      `

      item.appendChild(arrow)
      item.appendChild(icon)
      item.appendChild(label)

      item.addEventListener('click', () => this.jumpTo(node.slug))
      item.addEventListener('mouseenter', () => {
        item.style.background = 'var(--sideBarItemHoverBgColor, #f3f4f6)'
      })
      item.addEventListener('mouseleave', () => {
        if (item.dataset.active !== 'true') {
          item.style.background = 'transparent'
        }
      })

      parent.appendChild(item)

      if (hasChildren && !isCollapsed) {
        this.renderTree(node.children, parent, level + 1)
      }
    })
  }

  toggleNode(slug) {
    if (this.collapsedNodes.has(slug)) {
      this.collapsedNodes.delete(slug)
    } else {
      this.collapsedNodes.add(slug)
    }
    this.render()
  }

  jumpTo(slug) {
    this.currentSlug = slug
    const targetElement = document.getElementById(slug)
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else {
      const elements = this.muya.container.querySelectorAll(`[id="${slug}"], [data-key="${slug}"]`)
      if (elements.length) {
        elements[0].scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    }
    this.highlightCurrent(slug)
  }

  highlightCurrent(slug) {
    if (!this.panel) return

    const items = this.panel.querySelectorAll('.mu-outline-item')
    items.forEach(item => {
      if (item.dataset.slug === slug) {
        item.dataset.active = 'true'
        item.style.background = 'var(--sideBarItemHoverBgColor, #f3f4f6)'
        item.style.color = 'var(--themeColor, #3b82f6)'
      } else {
        item.dataset.active = 'false'
        if (item.matches(':hover')) {
          item.style.background = 'var(--sideBarItemHoverBgColor, #f3f4f6)'
        } else {
          item.style.background = 'transparent'
        }
        item.style.color = 'var(--sideBarColor, #374151)'
      }
    })
  }

  show() {
    this.isVisible = true
    if (this.container) {
      this.container.style.display = 'flex'
    }
    this.render()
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
    
    if (this._unsubscribeModeChange) {
      this._unsubscribeModeChange()
      this._unsubscribeModeChange = null
    }
    
    if (this.container && this.container.parentNode) {
      this.container.parentNode.removeChild(this.container)
    }
    this.container = null
  }
}

export default Outline
