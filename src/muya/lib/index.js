import ContentState from './contentState'
import EventCenter from './eventHandler/event'
import MouseEvent from './eventHandler/mouseEvent'
import Clipboard from './eventHandler/clipboard'
import Keyboard from './eventHandler/keyboard'
import DragDrop from './eventHandler/dragDrop'
import Resize from './eventHandler/resize'
import ClickEvent from './eventHandler/clickEvent'
import { CLASS_OR_ID, MUYA_DEFAULT_OPTION } from './config'
import { wordCount, debounce, generateGithubSlug, scanImageResources, convertToRelativePath } from './utils'
import ExportMarkdown from './utils/exportMarkdown'
import ExportHtml from './utils/exportHtml'
import ToolTip from './ui/tooltip'
import AssetPanel from './ui/assetPanel'
import I18nCSS from './utils/i18nCSS'
import Outline from './ui/outline'
import { ipcRenderer } from 'electron'
import './assets/styles/index.css'

export const BLOCK_TYPES = {
  HEADING: 'heading',
  CODE: 'code',
  MERMAID: 'mermaid',
  TABLE: 'table',
  MATH: 'math',
  IMAGE: 'image'
}

class Muya {
  static plugins = []

  static use(plugin, options = {}) {
    this.plugins.push({
      plugin,
      options
    })
  }

  constructor(container, options) {
    this.options = Object.assign({}, MUYA_DEFAULT_OPTION, options)
    const { markdown } = this.options
    this.markdown = markdown
    this.container = getContainer(container, this.options)
    this.eventCenter = new EventCenter()
    this.tooltip = new ToolTip(this)
    this.assetPanel = new AssetPanel(this)
    this.outline = new Outline(this, this.options.outlineOptions)
    this._sessionTabId = this.options.sessionTabId || null
    this._sessionWindowId = this.options.sessionWindowId || null
    this._sessionContentDebounce = null
    this._sessionScrollDebounce = null

    this._outlineActiveFilters = new Set(Object.values(BLOCK_TYPES))
    this._outlineCollapsedNodes = new Set()
    this._persistentCurrentSlug = null
    this._lastToc = null
    this._lastTocSlugs = new Set()
    this._persistentCurrentLine = -1
    // UI plugins
    if (Muya.plugins.length) {
      for (const { plugin: Plugin, options: opts } of Muya.plugins) {
        this[Plugin.pluginName] = new Plugin(this, opts)
      }
    }

    this.contentState = new ContentState(this, this.options)
    this.clipboard = new Clipboard(this)
    this.clickEvent = new ClickEvent(this)
    this.keyboard = new Keyboard(this)
    this.dragdrop = new DragDrop(this)
    this.resize = new Resize(this)
    this.mouseEvent = new MouseEvent(this)
    this.i18nCSS = new I18nCSS(this.options.t)
    this.init()
  }

  init() {
    const { container, contentState, eventCenter } = this
    contentState.stateRender.setContainer(container.children[0])
    eventCenter.subscribe('stateChange', this.dispatchChange)
    const { markdown } = this
    const { focusMode } = this.options

    // Initialize CSS variables for internationalization
    if (this.i18nCSS) {
      this.i18nCSS.updateCSSVariables()
    }

    this.setMarkdown(markdown)
    this.setFocusMode(focusMode)
    this.mutationObserver()

    const handleScroll = debounce(() => {
      eventCenter.dispatch('scroll', {
        scrollTop: container.scrollTop
      })
      this._sessionSyncScroll(container.scrollTop, null)
    }, 100)

    eventCenter.attachDOMEvent(container, 'focus', () => {
      eventCenter.dispatch('focus')
    })
    eventCenter.attachDOMEvent(container, 'blur', () => {
      eventCenter.dispatch('blur')
    })
    eventCenter.attachDOMEvent(container, 'scroll', handleScroll)
  }

  mutationObserver() {
    // Select the node that will be observed for mutations
    const { container, eventCenter } = this

    // Options for the observer (which mutations to observe)
    const config = { childList: true, subtree: true }

    // Callback function to execute when mutations are observed
    const callback = (mutationsList, observer) => {
      for (const mutation of mutationsList) {
        if (mutation.type === 'childList') {
          const { removedNodes, target } = mutation
          // If the code executes any of the following `if` statements, the editor has gone wrong.
          // need to report bugs.
          if (removedNodes && removedNodes.length) {
            const hasTable = Array.from(removedNodes).some(
              (node) => node.nodeType === 1 && node.closest('table.ag-paragraph')
            )
            if (hasTable) {
              eventCenter.dispatch('crashed')
              console.warn('There was a problem with the table deletion.')
            }
          }

          if (target.getAttribute('id') === 'ag-editor-id' && target.childElementCount === 0) {
            // TODO: the editor can not be input any more. report bugs and recovery...
            eventCenter.dispatch('crashed')
            console.warn('editor crashed, and can not be input any more.')
          }
        }
      }
    }

    // Create an observer instance linked to the callback function
    this._mutationObserver = new MutationObserver(callback)

    // Start observing the target node for configured mutations
    this._mutationObserver.observe(container, config)
  }

  setSessionContext(windowId, tabId) {
    this._sessionWindowId = windowId
    this._sessionTabId = tabId
  }

  _sessionSyncContent(markdown, cursor) {
    if (!this._sessionWindowId || !this._sessionTabId) return
    if (this._sessionContentDebounce) {
      clearTimeout(this._sessionContentDebounce)
    }
    this._sessionContentDebounce = setTimeout(() => {
      this._sessionContentDebounce = null
      try {
        ipcRenderer.send('mt::session-tab-content', this._sessionWindowId, this._sessionTabId, {
          content: markdown,
          cursor: cursor || null,
          isDirty: true
        })
      } catch (_) {
      }
    }, 300)
  }

  _sessionSyncScroll(scrollTop, cursor) {
    if (!this._sessionWindowId || !this._sessionTabId) return
    if (this._sessionScrollDebounce) {
      clearTimeout(this._sessionScrollDebounce)
    }
    this._sessionScrollDebounce = setTimeout(() => {
      this._sessionScrollDebounce = null
      try {
        ipcRenderer.send('mt::session-tab-scroll', this._sessionWindowId, this._sessionTabId, {
          scrollTop: scrollTop,
          cursor: cursor || null
        })
      } catch (_) {
      }
    }, 100)
  }

  dispatchChange = () => {
    const { eventCenter } = this
    const markdown = (this.markdown = this.getMarkdown())
    const wordCount = this.getWordCount(markdown)
    const cursor = this.getCursor()
    const muyaIndexCursor = this.contentState.getMuyaIndexCursor()
    const history = this.getHistory()
    const toc = this.getTOC()

    const tocChangeInfo = this._detectTocChanges(toc)

    if (cursor && cursor.start) {
      const currentSlug = cursor.start.key
      if (currentSlug) {
        const line = this.findLineBySlug(currentSlug)
        if (line >= 0) {
          this._persistentCurrentLine = line
        }
      }
    }

    this._validateAndUpdatePersistentSlug(toc)

    if (tocChangeInfo && tocChangeInfo.changed) {
      const collapsedChanged = this._cleanupCollapsedNodes(toc)
      if (collapsedChanged) {
        tocChangeInfo.collapsedNodesCleaned = true
      }
      if (tocChangeInfo.headingLevelChanged) {
        this._outlineCollapsedNodes.clear()
      }
    }

    const currentSlug = this.getCurrentOutlineSlug()
    if (currentSlug) {
      this._persistentCurrentSlug = currentSlug
    } else if (this._persistentCurrentSlug && !this._findTocItem(this._persistentCurrentSlug)) {
      this._persistentCurrentSlug = this._findFallbackSlug(toc)
    }

    this._invalidateSlugMaps()

    this._sessionSyncContent(markdown, cursor)

    eventCenter.dispatch('change', {
      markdown,
      wordCount,
      cursor,
      muyaIndexCursor,
      history,
      toc,
      tocChange: tocChangeInfo
    })

    if (tocChangeInfo && tocChangeInfo.changed && this._persistentCurrentSlug) {
      setTimeout(() => {
        this.locateOutlineItem(this._persistentCurrentSlug)
      }, 0)
    }
  }

  dispatchSelectionChange = (cursor) => {
    const selectionChanges = this.contentState.selectionChange(cursor)

    if (!this.container) return

    const currentSlug = this.getCurrentOutlineSlug()
    if (currentSlug) {
      this._persistentCurrentSlug = currentSlug
    }

    this.eventCenter.dispatch('selectionChange', selectionChanges)
    this.eventCenter.dispatch('scroll', { scrollTop: this.container.scrollTop })
    this._sessionSyncScroll(this.container.scrollTop, cursor)
  }

  dispatchSelectionFormats = (cursor) => {
    const { formats } = this.contentState.selectionFormats(cursor)

    this.eventCenter.dispatch('selectionFormats', formats)
  }

  getMarkdown() {
    const blocks = this.contentState.getBlocks()
    const { isGitlabCompatibilityEnabled, listIndentation } = this.contentState
    return new ExportMarkdown(blocks, listIndentation, isGitlabCompatibilityEnabled).generate()
  }

  getHistory() {
    return this.contentState.getHistory()
  }

  getBlockType(block) {
    const { type, functionType, children } = block

    if (/^h\d$/.test(type)) {
      return BLOCK_TYPES.HEADING
    }

    if (type === 'pre' || (type === 'figure' && functionType === 'code')) {
      const langInput = children.find(c => c.functionType === 'languageInput')
      if (langInput && langInput.text) {
        const lang = langInput.text.toLowerCase()
        if (lang === 'mermaid') {
          return BLOCK_TYPES.MERMAID
        }
        if (lang === 'math' || lang === 'katex' || lang === 'latex') {
          return BLOCK_TYPES.MATH
        }
      }
      return BLOCK_TYPES.CODE
    }

    if (type === 'figure' && functionType === 'table') {
      return BLOCK_TYPES.TABLE
    }

    if (type === 'figure' && functionType === 'multiplemath') {
      return BLOCK_TYPES.MATH
    }

    if (type === 'figure' && functionType === 'html') {
      const hasImage = children && children.some(c =>
        c.type === 'span' && c.text && /<img[\s>]/i.test(c.text)
      )
      if (hasImage) {
        return BLOCK_TYPES.IMAGE
      }
    }

    if (children && children.length) {
      const hasImage = children.some(c => {
        if (c.functionType === 'image') return true
        if (c.type === 'span' && c.text) {
          if (/!\[.*\]\(.*\)/.test(c.text)) return true
        }
        return false
      })
      if (hasImage && !(/h\d/.test(type))) {
        return BLOCK_TYPES.IMAGE
      }
    }

    return null
  }

  getBlockContent(block, blockType) {
    const { children, headingStyle } = block

    switch (blockType) {
      case BLOCK_TYPES.HEADING: {
        const { text } = children[0]
        return headingStyle === 'setext'
          ? text.trim()
          : text.replace(/^\s*#{1,6}\s{1,}/, '').trim()
      }

      case BLOCK_TYPES.CODE: {
        const langInput = children.find(c => c.functionType === 'languageInput')
        const lang = langInput ? langInput.text || '' : ''
        const codeContent = children.find(c => c.functionType === 'codeContent')
        const firstLine = codeContent ? codeContent.text.split('\n')[0] : ''
        const preview = firstLine.length > 30 ? firstLine.substring(0, 30) + '...' : firstLine
        return lang ? `[${lang}] ${preview}` : `[Code] ${preview}`
      }

      case BLOCK_TYPES.MERMAID: {
        const codeContent = children.find(c => c.functionType === 'codeContent')
        if (codeContent && codeContent.text) {
          const firstLine = codeContent.text.split('\n')[0].trim()
          const diagramType = firstLine.replace(/^\s*/, '').split(/\s/)[0] || ''
          if (diagramType) {
            return `[Mermaid: ${diagramType}]`
          }
        }
        return '[Mermaid Diagram]'
      }

      case BLOCK_TYPES.TABLE: {
        const rows = children.filter(c => c.type === 'tr')
        const rowCount = rows.length
        const firstRow = rows[0]
        const colCount = firstRow?.children?.length || 0
        if (firstRow && firstRow.children) {
          const headers = firstRow.children.map(c => {
            const text = c.children && c.children[0] ? (c.children[0].text || '').trim() : ''
            return text.length > 10 ? text.substring(0, 10) + '...' : text
          })
          const headerText = headers.filter(Boolean).join(', ')
          if (headerText) {
            return `[${colCount}x${rowCount}] ${headerText}`
          }
        }
        return `[Table: ${colCount}x${rowCount}]`
      }

      case BLOCK_TYPES.MATH: {
        const codeContent = children.find(c => c.functionType === 'codeContent')
        if (!codeContent) {
          const mathBlock = children.find(c => c.type === 'span' && c.text)
          if (mathBlock) {
            const formula = mathBlock.text.replace(/^\$\$\s*/, '').replace(/\s*\$\$$/, '').trim()
            const preview = formula.length > 30 ? formula.substring(0, 30) + '...' : formula
            return preview ? `[Math] ${preview}` : '[Math Block]'
          }
        }
        if (codeContent && codeContent.text) {
          const formula = codeContent.text.trim()
          const preview = formula.length > 30 ? formula.substring(0, 30) + '...' : formula
          return preview ? `[Math] ${preview}` : '[Math Block]'
        }
        return '[Math Block]'
      }

      case BLOCK_TYPES.IMAGE: {
        for (const child of (children || [])) {
          if (child.functionType === 'image') {
            const altMatch = child.text && child.text.match(/^!\[([^\]]*)\]/)
            if (altMatch && altMatch[1]) {
              return altMatch[1].length > 25 ? `[Image] ${altMatch[1].substring(0, 25)}...` : `[Image] ${altMatch[1]}`
            }
          }
          if (child.type === 'span' && child.text) {
            const altMatch = child.text.match(/!\[([^\]]*)\]\(/)
            if (altMatch && altMatch[1]) {
              return altMatch[1].length > 25 ? `[Image] ${altMatch[1].substring(0, 25)}...` : `[Image] ${altMatch[1]}`
            }
          }
        }
        return '[Image]'
      }

      default:
        return ''
    }
  }

  getBlockLevel(block, blockType) {
    if (blockType === BLOCK_TYPES.HEADING) {
      return +block.type.substring(1)
    }
    return 7
  }

  getTOCWithNesting() {
    const toc = this.getTOC()
    let lastHeadingLevel = 0

    for (const item of toc) {
      if (item.type === BLOCK_TYPES.HEADING) {
        lastHeadingLevel = item.lvl
      } else {
        item.lvl = lastHeadingLevel > 0 ? lastHeadingLevel + 1 : 7
      }
    }

    return toc
  }

  getTOC() {
    const blocks = this.contentState.getBlocks()
    const toc = []
    let lineNumber = 0

    const traverseBlocks = (blockList) => {
      for (const block of blockList) {
        const blockType = this.getBlockType(block)

        if (blockType) {
          const content = this.getBlockContent(block, blockType)
          const lvl = this.getBlockLevel(block, blockType)
          const slug = block.key

          toc.push({
            content,
            lvl,
            slug,
            type: blockType,
            githubSlug: generateGithubSlug(content),
            line: lineNumber
          })
        }

        if (block.children && block.children.length) {
          const blockType = this.getBlockType(block)
          if (!blockType) {
            const hasInlineImage = block.children.some(
              c => c.functionType === 'image' || (c.type === 'span' && c.text && /!\[.*\]\(.*\)/.test(c.text))
            )
            if (hasInlineImage) {
              toc.push({
                content: this.getBlockContent(block, BLOCK_TYPES.IMAGE),
                lvl: 7,
                slug: block.key,
                type: BLOCK_TYPES.IMAGE,
                githubSlug: generateGithubSlug('[Image]'),
                line: lineNumber
              })
            }
          }

          traverseBlocks(block.children)
        }

        lineNumber++
      }
    }

    traverseBlocks(blocks)

    return toc
  }

  getExtendedTOC(includeTypes = Object.values(BLOCK_TYPES)) {
    const toc = this.getTOC()
    return toc.filter(item => includeTypes.includes(item.type))
  }

  getFilteredTOC() {
    return this.getExtendedTOC(this._outlineActiveFilters)
  }

  setOutlineFilter(type, enabled) {
    if (enabled) {
      this._outlineActiveFilters.add(type)
    } else {
      if (this._outlineActiveFilters.size > 1) {
        this._outlineActiveFilters.delete(type)
      }
    }
    this._invalidateSlugMaps()
    return Array.from(this._outlineActiveFilters)
  }

  getOutlineFilters() {
    return Array.from(this._outlineActiveFilters)
  }

  toggleOutlineFilter(type) {
    const isActive = this._outlineActiveFilters.has(type)
    return this.setOutlineFilter(type, !isActive)
  }

  isOutlineItemFiltered(slug) {
    const item = this._findTocItem(slug)
    if (!item) return true
    return !this._outlineActiveFilters.has(item.type)
  }

  setOutlineNodeCollapsed(slug, collapsed) {
    if (collapsed) {
      this._outlineCollapsedNodes.add(slug)
    } else {
      this._outlineCollapsedNodes.delete(slug)
    }
    return collapsed
  }

  toggleOutlineNode(slug) {
    const collapsed = this._outlineCollapsedNodes.has(slug)
    return this.setOutlineNodeCollapsed(slug, !collapsed)
  }

  isOutlineNodeCollapsed(slug) {
    return this._outlineCollapsedNodes.has(slug)
  }

  expandAllOutlineNodes() {
    this._outlineCollapsedNodes.clear()
  }

  collapseAllOutlineNodes() {
    this._outlineCollapsedNodes.clear()
    const toc = this.getFilteredTOC()
    const hasChildren = new Set()
    const stack = []

    for (const item of toc) {
      while (stack.length && stack[stack.length - 1].lvl >= item.lvl) {
        stack.pop()
      }
      if (stack.length > 0) {
        hasChildren.add(stack[stack.length - 1].slug)
      }
      stack.push(item)
    }

    for (const slug of hasChildren) {
      this._outlineCollapsedNodes.add(slug)
    }
  }

  _findTocItem(slug) {
    const toc = this.getTOC()
    return toc.find(item => item.slug === slug) || null
  }

  _getHeadingParentsOf(slug) {
    const toc = this.getTOC()
    const parents = []
    let headingStack = []
    let found = false

    for (const item of toc) {
      if (item.type === BLOCK_TYPES.HEADING) {
        while (headingStack.length && headingStack[headingStack.length - 1].lvl >= item.lvl) {
          headingStack.pop()
        }
        headingStack.push(item)
      }

      if (item.slug === slug) {
        found = true
        break
      }
    }

    if (found) {
      for (const h of headingStack) {
        if (h.slug !== slug) {
          parents.push(h.slug)
        }
      }
    }

    return parents
  }

  _ensurePathVisible(slug) {
    const parents = this._getHeadingParentsOf(slug)
    let changed = false

    for (const parentSlug of parents) {
      if (this._outlineCollapsedNodes.has(parentSlug)) {
        this._outlineCollapsedNodes.delete(parentSlug)
        changed = true
      }
    }

    return changed
  }

  _isItemVisible(slug) {
    if (this.isOutlineItemFiltered(slug)) return false

    const parents = this._getHeadingParentsOf(slug)
    for (const parentSlug of parents) {
      if (this._outlineCollapsedNodes.has(parentSlug)) {
        return false
      }
    }

    return true
  }

  _findNearestVisibleSlug(slug) {
    const toc = this.getFilteredTOC()
    if (toc.length === 0) return null

    let itemIndex = -1
    for (let i = 0; i < toc.length; i++) {
      if (toc[i].slug === slug) {
        itemIndex = i
        break
      }
    }

    if (itemIndex === -1) {
      const item = this._findTocItem(slug)
      if (!item) return this._findNearestVisibleSlugByLine()

      let nearestIndex = 0
      let minDist = Infinity
      for (let i = 0; i < toc.length; i++) {
        const dist = Math.abs(toc[i].line - item.line)
        if (dist < minDist) {
          minDist = dist
          nearestIndex = i
        }
      }
      itemIndex = nearestIndex
    }

    for (let offset = 0; offset < toc.length; offset++) {
      const beforeIdx = itemIndex - offset
      const afterIdx = itemIndex + offset

      if (beforeIdx >= 0 && this._isItemVisible(toc[beforeIdx].slug)) {
        return toc[beforeIdx].slug
      }

      if (offset > 0 && afterIdx < toc.length && this._isItemVisible(toc[afterIdx].slug)) {
        return toc[afterIdx].slug
      }
    }

    return toc[0] ? toc[0].slug : null
  }

  _findNearestVisibleSlugByLine() {
    const currentSlug = this.getCurrentOutlineSlug()
    if (currentSlug) {
      return this._findNearestVisibleSlug(currentSlug)
    }
    const toc = this.getFilteredTOC()
    return toc.length > 0 ? toc[0].slug : null
  }

  _invalidateSlugMaps() {
    this._slugToLineMap = null
    this._lineToSlugMap = null
  }

  _detectTocChanges(newToc) {
    const oldToc = this._lastToc
    const oldSlugs = this._lastTocSlugs

    const newSlugs = new Set(newToc.map(item => item.slug))

    const added = []
    const removed = []
    const modified = []

    for (const item of newToc) {
      if (!oldSlugs.has(item.slug)) {
        added.push(item)
      }
    }

    for (const item of (oldToc || [])) {
      if (!newSlugs.has(item.slug)) {
        removed.push(item)
      }
    }

    if (oldToc && oldToc.length === newToc.length) {
      for (let i = 0; i < newToc.length; i++) {
        const newItem = newToc[i]
        const oldItem = oldToc[i]
        if (newItem.slug === oldItem.slug) {
          if (newItem.content !== oldItem.content || newItem.lvl !== oldItem.lvl || newItem.type !== oldItem.type) {
            modified.push({
              slug: newItem.slug,
              old: oldItem,
              new: newItem
            })
          }
        }
      }
    }

    const headingLevelChanged = modified.some(m =>
      m.old.type === BLOCK_TYPES.HEADING &&
      m.new.type === BLOCK_TYPES.HEADING &&
      m.old.lvl !== m.new.lvl
    )

    const changed = added.length > 0 || removed.length > 0 || modified.length > 0

    this._lastToc = newToc
    this._lastTocSlugs = newSlugs

    return {
      changed,
      added,
      removed,
      modified,
      headingLevelChanged,
      wasEmpty: !oldToc || oldToc.length === 0,
      isEmpty: newToc.length === 0
    }
  }

  _validateAndUpdatePersistentSlug(toc) {
    if (!this._persistentCurrentSlug) return

    const slugExists = toc.some(item => item.slug === this._persistentCurrentSlug)
    if (slugExists) return

    const deletedItem = this._lastToc
      ? this._lastToc.find(item => item.slug === this._persistentCurrentSlug)
      : null

    const fallbackLine = deletedItem && deletedItem.line !== undefined
      ? deletedItem.line
      : this._persistentCurrentLine

    const fallback = this._findFallbackSlugByLine(toc, fallbackLine)
    if (fallback) {
      this._persistentCurrentSlug = fallback
    }
  }

  _cleanupCollapsedNodes(toc) {
    const validSlugs = new Set(toc.map(item => item.slug))
    const headingSlugs = new Set(
      toc.filter(item => item.type === BLOCK_TYPES.HEADING).map(item => item.slug)
    )

    const toRemove = []
    for (const slug of this._outlineCollapsedNodes) {
      if (!validSlugs.has(slug) || !headingSlugs.has(slug)) {
        toRemove.push(slug)
      }
    }

    for (const slug of toRemove) {
      this._outlineCollapsedNodes.delete(slug)
    }

    return toRemove.length > 0
  }

  _findFallbackSlug(toc) {
    if (toc.length === 0) return null

    if (this._persistentCurrentLine >= 0) {
      const byLine = this._findFallbackSlugByLine(toc, this._persistentCurrentLine)
      if (byLine) return byLine
    }

    if (this._persistentCurrentSlug && this._lastToc) {
      const deletedItem = this._lastToc.find(item => item.slug === this._persistentCurrentSlug)
      if (deletedItem && deletedItem.line !== undefined) {
        const byLine = this._findFallbackSlugByLine(toc, deletedItem.line)
        if (byLine) return byLine
      }
    }

    const current = this.getCurrentOutlineSlug()
    if (current) return current

    return toc[0] ? toc[0].slug : null
  }

  _findFallbackSlugByLine(toc, targetLine) {
    if (targetLine < 0 || toc.length === 0) return null

    let bestMatch = null
    let bestDist = Infinity

    for (const item of toc) {
      if (item.line === undefined) continue

      const dist = Math.abs(item.line - targetLine)
      if (dist < bestDist) {
        bestDist = dist
        bestMatch = item.slug
      }

      if (item.line > targetLine) {
        break
      }
    }

    if (!bestMatch && toc.length > 0) {
      bestMatch = toc[toc.length - 1].slug
    }

    return bestMatch
  }

  getPersistentCurrentSlug() {
    if (this._persistentCurrentSlug) {
      const item = this._findTocItem(this._persistentCurrentSlug)
      if (item) return this._persistentCurrentSlug

      const fallback = this._findFallbackSlug(this.getTOC())
      if (fallback) {
        this._persistentCurrentSlug = fallback
        return fallback
      }
    }

    const current = this.getCurrentOutlineSlug()
    if (current) {
      this._persistentCurrentSlug = current
      const line = this.findLineBySlug(current)
      if (line >= 0) {
        this._persistentCurrentLine = line
      }
    }

    return this._persistentCurrentSlug
  }

  setPersistentCurrentSlug(slug) {
    if (slug) {
      this._persistentCurrentSlug = slug
    }
  }

  locateOutlineItem(slug) {
    this._buildSlugLineMaps()

    if (!slug) {
      slug = this.getPersistentCurrentSlug()
    }

    if (!slug) {
      return false
    }

    this._persistentCurrentSlug = slug

    if (this.isOutlineItemFiltered(slug)) {
      const nearestSlug = this._findNearestVisibleSlug(slug)
      if (nearestSlug && nearestSlug !== slug) {
        this._persistentCurrentSlug = nearestSlug
        slug = nearestSlug
      }
    }

    this._ensurePathVisible(slug)

    this.eventCenter.dispatch('outlineLocate', {
      slug,
      originalSlug: this._persistentCurrentSlug
    })

    if (this.isSourceCodeMode) {
      return this._locateSourceOutlineItem(slug)
    } else {
      return this._locatePreviewOutlineItem(slug)
    }
  }

  _buildSlugLineMaps() {
    const toc = this.getTOC()
    const slugToLine = new Map()
    const lineToSlug = new Map()

    for (const item of toc) {
      if (item.line !== undefined) {
        slugToLine.set(item.slug, item.line)
        lineToSlug.set(item.line, item.slug)
      }
    }

    this._slugToLineMap = slugToLine
    this._lineToSlugMap = lineToSlug
    return { slugToLine, lineToSlug }
  }

  _ensureSlugLineMaps() {
    if (!this._slugToLineMap || !this._lineToSlugMap) {
      this._buildSlugLineMaps()
    }
    return { slugToLine: this._slugToLineMap, lineToSlug: this._lineToSlugMap }
  }

  findLineBySlug(slug) {
    const { slugToLine } = this._ensureSlugLineMaps()
    return slugToLine.get(slug) ?? -1
  }

  findSlugByLine(lineNumber) {
    if (lineNumber < 0) return null
    const { lineToSlug } = this._ensureSlugLineMaps()

    if (lineToSlug.has(lineNumber)) {
      return lineToSlug.get(lineNumber)
    }

    let bestMatch = null
    let bestLine = -1

    for (const [line, slug] of lineToSlug.entries()) {
      if (line <= lineNumber && line > bestLine) {
        bestLine = line
        bestMatch = slug
      }
    }

    return bestMatch
  }

  getCurrentOutlineSlug() {
    const { slugToLine } = this._ensureSlugLineMaps()

    if (this.isSourceCodeMode) {
      const cm = this._getSourceCodeEditor()
      if (cm) {
        try {
          const line = typeof cm.getCursor === 'function' ? cm.getCursor().line : -1
          if (line >= 0) {
            return this.findSlugByLine(line)
          }
        } catch (_) {}
      }
    }

    const cursor = this.getCursor()
    if (cursor && cursor.start && cursor.start.key) {
      if (slugToLine.has(cursor.start.key) || this.getTOC().some(item => item.slug === cursor.start.key)) {
        return cursor.start.key
      }
      const line = slugToLine.get(cursor.start.key)
      if (line !== undefined) {
        return cursor.start.key
      }
    }

    if (cursor && cursor.start) {
      const muyaIndex = cursor.start.muyaIndex
      if (muyaIndex !== undefined && muyaIndex !== null) {
        const line = typeof muyaIndex === 'number' ? muyaIndex : (muyaIndex.line ?? -1)
        if (line >= 0) {
          return this.findSlugByLine(line)
        }
      }
    }

    return null
  }

  locateOutlineItem(slug) {
    this._buildSlugLineMaps()

    if (this.isSourceCodeMode) {
      return this._locateSourceOutlineItem(slug)
    } else {
      return this._locatePreviewOutlineItem(slug)
    }
  }

  _locatePreviewOutlineItem(slug) {
    let targetElement = document.getElementById(slug)

    if (!targetElement) {
      targetElement = this.container.querySelector(`[data-key="${slug}"]`)
    }

    if (!targetElement) {
      const allKeys = this.container.querySelectorAll('[data-key]')
      for (const el of allKeys) {
        if (el.getAttribute('data-key') === slug) {
          targetElement = el
          break
        }
      }
    }

    if (!targetElement) return false

    const containerRect = this.container.getBoundingClientRect()
    const elementRect = targetElement.getBoundingClientRect()
    const elementTop = elementRect.top - containerRect.top + this.container.scrollTop
    const targetScrollTop = elementTop - containerRect.height / 4

    this.container.scrollTo({
      top: targetScrollTop,
      behavior: 'smooth'
    })

    this._flashElement(targetElement)

    return true
  }

  _locateSourceOutlineItem(slug) {
    const lineNumber = this.findLineBySlug(slug)
    if (lineNumber < 0) return false

    const cm = this._getSourceCodeEditor()
    if (!cm) return false

    try {
      if (typeof cm.scrollIntoView === 'function') {
        cm.scrollIntoView({ line: lineNumber, ch: 0 }, 100)
      } else if (typeof cm.charCoords === 'function' && typeof cm.scrollTo === 'function') {
        const pos = cm.charCoords({ line: lineNumber, ch: 0 }, 'local')
        const scrollInfo = cm.getScrollInfo()
        const targetTop = pos.top - scrollInfo.clientHeight / 4
        cm.scrollTo(null, targetTop)
      }

      if (typeof cm.setCursor === 'function') {
        cm.setCursor({ line: lineNumber, ch: 0 })
      }

      if (typeof cm.focus === 'function') {
        cm.focus()
      }
    } catch (e) {
      console.warn('[Muya] Error locating outline item in source mode:', e)
      return false
    }

    return true
  }

  _getSourceCodeEditor() {
    if (this._cachedSourceEditor) {
      const el = this._cachedSourceEditor.getWrapperElement
        ? this._cachedSourceEditor.getWrapperElement()
        : null
      if (el && el.isConnected) {
        return this._cachedSourceEditor
      }
      this._cachedSourceEditor = null
    }

    const cmEls = document.querySelectorAll('.CodeMirror')
    for (const cmEl of cmEls) {
      if (cmEl.CodeMirror) {
        this._cachedSourceEditor = cmEl.CodeMirror
        return cmEl.CodeMirror
      }
    }

    const editorContainer = this.container.parentElement
    if (editorContainer && editorContainer.parentElement) {
      const siblings = editorContainer.parentElement.children
      for (const sibling of siblings) {
        if (sibling !== editorContainer) {
          const cm = sibling.querySelector('.CodeMirror')
          if (cm && cm.CodeMirror) {
            this._cachedSourceEditor = cm.CodeMirror
            return cm.CodeMirror
          }
        }
      }
    }

    return null
  }

  _flashElement(element) {
    this._ensureLocateHighlightStyle()

    const highlightId = 'mu-outline-locate-highlight'
    element.classList.add(highlightId)

    setTimeout(() => {
      element.classList.remove(highlightId)
    }, 1000)
  }

  setSourceCodeMode(isSourceMode, cursor = null) {
    this.isSourceCodeMode = isSourceMode
    this._slugToLineMap = null
    this._lineToSlugMap = null
    this._cachedSourceEditor = null

    const persistentSlug = this.getPersistentCurrentSlug()
    if (persistentSlug) {
      const line = this.findLineBySlug(persistentSlug)
      if (line >= 0) {
        this._persistentCurrentLine = line
      }
    }

    if (cursor && cursor.start) {
      this.lastCursorKey = cursor.start.key || cursor.start.muyaIndex
    } else {
      const currentCursor = this.getCursor()
      if (currentCursor && currentCursor.start) {
        this.lastCursorKey = currentCursor.start.key || currentCursor.start.muyaIndex
      }
    }

    const currentSlug = persistentSlug || this.getCurrentOutlineSlug()

    if (currentSlug) {
      this._persistentCurrentSlug = currentSlug
    }

    this.eventCenter.dispatch('sourceCodeModeChange', {
      mode: isSourceMode ? 'source' : 'preview',
      cursor: cursor || this.getCursor(),
      lastCursorKey: this.lastCursorKey,
      currentSlug,
      persistentSlug
    })

    setTimeout(() => {
      if (this._persistentCurrentSlug) {
        this.locateOutlineItem(this._persistentCurrentSlug)
      }
    }, 200)
  }

  getBlockLineOffset(key) {
    const blocks = this.contentState.getBlocks()
    let lineOffset = 0

    const traverse = (blockList) => {
      for (const block of blockList) {
        if (block.key === key) {
          return lineOffset
        }
        lineOffset++
        if (block.children && block.children.length) {
          const result = traverse(block.children)
          if (result !== -1) return result
        }
      }
      return -1
    }

    return traverse(blocks)
  }

  setHistory(history) {
    return this.contentState.setHistory(history)
  }

  clearHistory() {
    return this.contentState.history.clearHistory()
  }

  exportStyledHTML(options) {
    const { markdown } = this
    return new ExportHtml(markdown, this).generate(options)
  }

  exportHtml() {
    const { markdown } = this
    return new ExportHtml(markdown, this).renderHtml()
  }

  getWordCount(markdown) {
    return wordCount(markdown)
  }

  getCursor() {
    return this.contentState.getCursor()
  }

  setMarkdown(
    markdown,
    cursor,
    isRenderCursor = true,
    muyaIndexCursor = undefined,
    blocks = undefined
  ) {
    let finalCursor = null

    if (blocks && cursor) {
      // We have blocks and a cursor, so we can set the blocks and the cursor in the contentState.
      finalCursor = cursor
      this.contentState.setBlocks(JSON.parse(JSON.stringify(blocks)))
    } else if (muyaIndexCursor && muyaIndexCursor.anchor && muyaIndexCursor.focus) {
      // We do not have a cursor, but we have a muyaIndexCursor, which is not based on a block key.
      // We need to convert the muyaIndexCursor to a cursor, so we can set it in the contentState.

      // We need to add the CURSOR_ANCHOR_DNA and CURSOR_FOCUS_DNA to the markdown BEFORE parsing if we have a muyaIndexCursor.
      // This is because muyaIndexCursors are not based off a key to a specific block, so we don't know which it is
      // We get a muyaIndexCursor if we are using the Source Code editor.
      const cursorInfo = this.contentState.addCursorToMarkdown(markdown, muyaIndexCursor)
      // #54 https://github.com/marktext/marktext/issues/54 This line adds the cursor signature infront that messes up the markdown parsing, so we need to handle the
      // parsing of the cursor signatures in the lexer.
      const newMarkdown = cursorInfo.markdown

      this.contentState.importMarkdown(newMarkdown, true) // Tell the lexer to check for the cursor signatures.

      finalCursor = this.contentState.convertMuyaIndexCursortoCursor(muyaIndexCursor)
    } else {
      // No cursor defined, we can just parse the markdown
      this.contentState.importMarkdown(markdown)
    }

    this.contentState.importCursor(finalCursor)
    this.contentState.render(isRenderCursor)
    setTimeout(() => {
      this.dispatchChange()
    }, 0)
  }

  setCursor(cursor) {
    const markdown = this.getMarkdown()
    const isRenderCursor = true

    return this.setMarkdown(markdown, cursor, isRenderCursor)
  }

  createTable(tableChecker) {
    return this.contentState.createTable(tableChecker)
  }

  getSelection() {
    return this.contentState.selectionChange()
  }

  setFocusMode(bool) {
    const { container } = this
    const { focusMode } = this.options
    if (bool && !focusMode) {
      container.classList.add(CLASS_OR_ID.AG_FOCUS_MODE)
    } else {
      container.classList.remove(CLASS_OR_ID.AG_FOCUS_MODE)
    }
    this.options.focusMode = bool
  }

  setFont({ fontSize, lineHeight }) {
    if (fontSize) {
      this.options.fontSize = parseInt(fontSize, 10)
    }
    if (lineHeight) {
      this.options.lineHeight = lineHeight
    }
    this.contentState.render(false)
  }

  setTabSize(tabSize) {
    if (!tabSize || typeof tabSize !== 'number') {
      tabSize = 4
    } else if (tabSize < 1) {
      tabSize = 1
    } else if (tabSize > 4) {
      tabSize = 4
    }
    this.contentState.tabSize = tabSize
  }

  setListIndentation(listIndentation) {
    if (typeof listIndentation === 'number') {
      if (listIndentation < 1 || listIndentation > 4) {
        listIndentation = 1
      }
    } else if (listIndentation !== 'dfm') {
      listIndentation = 1
    }
    this.contentState.listIndentation = listIndentation
  }

  updateParagraph(type) {
    this.contentState.updateParagraph(type)
  }

  duplicate() {
    this.contentState.duplicate()
  }

  deleteParagraph() {
    this.contentState.deleteParagraph()
  }

  insertParagraph(location /* before or after */, text = '', outMost = false) {
    this.contentState.insertParagraph(location, text, outMost)
  }

  editTable(data) {
    this.contentState.editTable(data)
  }

  hasFocus() {
    return document.activeElement === this.container
  }

  focus() {
    this.contentState.setCursor()
    this.container.focus()
  }

  blur(isRemoveAllRange = false, unSelect = false) {
    if (isRemoveAllRange) {
      const selection = document.getSelection()
      selection.removeAllRanges()
    }

    if (unSelect) {
      this.contentState.selectedImage = null
      this.contentState.selectedTableCells = null
    }

    this.hideAllFloatTools()
    this.container.blur()
  }

  format(type) {
    this.contentState.format(type)
  }

  insertImage(imageInfo) {
    this.contentState.insertImage(imageInfo)
  }

  search(value, opt) {
    const { selectHighlight } = opt
    this.contentState.search(value, opt)
    this.contentState.render(!!selectHighlight)
    return this.contentState.searchMatches
  }

  replace(value, opt) {
    this.contentState.replace(value, opt)
    this.contentState.render(false)
    return this.contentState.searchMatches
  }

  find(action /* pre or next */) {
    this.contentState.find(action)
    this.contentState.render(false)
    return this.contentState.searchMatches
  }

  on(event, listener) {
    this.eventCenter.subscribe(event, listener)
  }

  off(event, listener) {
    this.eventCenter.unsubscribe(event, listener)
  }

  once(event, listener) {
    this.eventCenter.subscribeOnce(event, listener)
  }

  toggleAssetPanel() {
    this.assetPanel.toggle()
  }

  scanImageAssets(options = {}) {
    return scanImageResources(this.markdown, {
      baseDirectory: options.baseDirectory || window.DIRNAME,
      markdownPath: options.markdownPath || null,
      fileExistenceMap: options.fileExistenceMap || {}
    })
  }

  locateImage(imageInfo) {
    if (!this.container || imageInfo.line < 0) return false

    this._ensureLocateHighlightStyle()

    const blocks = this.contentState.getBlocks()
    if (!blocks || blocks.length === 0) return false

    let currentLine = 0
    let targetBlock = null

    for (const block of blocks) {
      const text = block.text || ''
      const lineCount = text.split('\n').length || 1
      if (imageInfo.line >= currentLine && imageInfo.line < currentLine + lineCount) {
        targetBlock = block
        break
      }
      currentLine += lineCount
    }

    if (!targetBlock) return false

    const blockElement = document.getElementById(targetBlock.key)
    if (!blockElement) return false

    const imageElements = blockElement.querySelectorAll('.ag-inline-image')
    let targetImage = null

    for (const imgEl of imageElements) {
      const rawEl = imgEl.querySelector('[data-raw]')
      if (rawEl) {
        const raw = rawEl.getAttribute('data-raw') || ''
        if (raw.includes(imageInfo.originalSrc)) {
          targetImage = imgEl
          break
        }
      }
    }

    if (!targetImage && imageElements.length > 0) {
      targetImage = imageElements[0]
    }

    if (!targetImage) return false

    blockElement.scrollIntoView({ behavior: 'smooth', block: 'center' })

    targetImage.classList.add('ag-image-locate-highlight')
    setTimeout(() => {
      targetImage.classList.remove('ag-image-locate-highlight')
    }, 2000)

    return true
  }

  convertImagePathsToRelative(images, baseDir) {
    if (!images || images.length === 0 || !baseDir) return

    const replacements = []

    for (const image of images) {
      if (image.isAbsolute && image.category === 'local') {
        const relativePath = convertToRelativePath(image.absolutePath, baseDir)
        replacements.push({
          oldSrc: image.src,
          newSrc: relativePath
        })
      }
    }

    if (replacements.length === 0) return

    let markdown = this.markdown
    for (const { oldSrc, newSrc } of replacements) {
      const escapedOldSrc = oldSrc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const regex = new RegExp(`(!\\[[^\\]]*\\]\\()${escapedOldSrc}(\\s*["'][^"']*["']?\\))`, 'g')
      markdown = markdown.replace(regex, `$1${newSrc}$2`)
    }

    this.setMarkdown(markdown)
  }

  _ensureLocateHighlightStyle() {
    if (document.getElementById('ag-locate-highlight-style')) return

    const style = document.createElement('style')
    style.id = 'ag-locate-highlight-style'
    style.textContent = `
      .ag-image-locate-highlight {
        animation: ag-locate-pulse 0.5s ease-in-out 2;
        box-shadow: 0 0 0 3px var(--accent-color, #4a90d9);
        border-radius: 4px;
      }
      @keyframes ag-locate-pulse {
        0%, 100% { box-shadow: 0 0 0 3px var(--accent-color, #4a90d9); }
        50% { box-shadow: 0 0 0 6px var(--accent-color-light, #7ab8f5); }
      }
      .mu-outline-locate-highlight {
        outline: 2px solid var(--themeColor, #3b82f6);
        outline-offset: 2px;
        transition: outline 0.3s ease;
      }
    `
    document.head.appendChild(style)
  }

  invalidateImageCache() {
    this.contentState.stateRender.invalidateImageCache()
    this.contentState.render(true)
  }

  undo() {
    this.contentState.history.undo()

    this.dispatchSelectionChange()
    this.dispatchSelectionFormats()
    this.dispatchChange()
  }

  redo() {
    this.contentState.history.redo()

    this.dispatchSelectionChange()
    this.dispatchSelectionFormats()
    this.dispatchChange()
  }

  selectAll() {
    if (!this.hasFocus() && !this.contentState.selectedTableCells) {
      return
    }
    this.contentState.selectAll()
  }

  /**
   * Get all images' src from the given markdown.
   * @param {string} markdown you want to extract images from this markdown.
   */
  extractImages(markdown = this.markdown) {
    return this.contentState.extractImages(markdown)
  }

  copyAsRich() {
    this.clipboard.copyAsRich()
  }

  copyAsHtml() {
    this.clipboard.copyAsHtml()
  }

  pasteAsPlainText() {
    this.clipboard.pasteAsPlainText()
  }

  /**
   * Copy the anchor block contains the block with `info`. like copy as markdown.
   * @param {string|object} key the block key or block
   */
  copy(info) {
    return this.clipboard.copy('copyBlock', info)
  }

  setOptions(options, needRender = false) {
    // FIXME: Just to be sure, disabled due to #1648.
    if (options.codeBlockLineNumbers) {
      options.codeBlockLineNumbers = false
    }

    Object.assign(this.options, options)
    if (needRender) {
      this.contentState.render(false, true)
    }

    // Set quick insert hint visibility
    const hideQuickInsertHint = options.hideQuickInsertHint
    if (typeof hideQuickInsertHint !== 'undefined') {
      const hasClass = this.container.classList.contains('ag-show-quick-insert-hint')
      if (hideQuickInsertHint && hasClass) {
        this.container.classList.remove('ag-show-quick-insert-hint')
      } else if (!hideQuickInsertHint && !hasClass) {
        this.container.classList.add('ag-show-quick-insert-hint')
      }
    }

    // Set spellcheck container attribute
    const spellcheckEnabled = options.spellcheckEnabled
    if (typeof spellcheckEnabled !== 'undefined') {
      this.container.setAttribute('spellcheck', !!spellcheckEnabled)
    }

    if (options.bulletListMarker) {
      this.contentState.turndownConfig.bulletListMarker = options.bulletListMarker
    }

    // Update I18n CSS variables
    if (options.t && this.i18nCSS) {
      this.i18nCSS.setTranslationFunction(options.t)
    }
  }

  hideAllFloatTools() {
    return this.keyboard.hideAllFloatTools()
  }

  /**
   * Replace the word range with the given replacement.
   *
   * @param {*} line A line block reference of the line that contains the word to
   *                 replace - must be a valid reference!
   * @param {*} wordCursor The range of the word to replace (line: "abc >foo< abc"
   *                       whereas `>`/`<` is start and end of `wordCursor`). This
   *                       range is replaced by `replacement`.
   * @param {string} replacement The replacement.
   * @param {boolean} setCursor Shoud we update the editor cursor?
   */
  replaceWordInline(line, wordCursor, replacement, setCursor = false) {
    this.contentState.replaceWordInline(line, wordCursor, replacement, setCursor)
  }

  /**
   * Replace the current selected word with the given replacement.
   *
   * NOTE: Unsafe method because exacly one word have to be selected. This
   * is currently used to replace a misspelled word in MarkText that was selected
   * by Chromium.
   *
   * @param {string} word The old word that should be replaced. The whole word must be selected.
   * @param {string} replacement The word to replace the selecte one.
   * @returns {boolean} True on success.
   */
  _replaceCurrentWordInlineUnsafe(word, replacement) {
    // __MARKTEXT_PATCH__
    return this.contentState._replaceCurrentWordInlineUnsafe(word, replacement)
  }

  destroy() {
    this.contentState.clear()
    this.quickInsert?.destroy()
    this.codePicker?.destroy()
    this.tablePicker?.destroy()
    this.emojiPicker?.destroy()
    this.imagePathPicker?.destroy()
    this.assetPanel?.destroy()
    this.outline?.destroy()
    this._mutationObserver?.disconnect()
    this._mutationObserver = null
    this.eventCenter.detachAllDomEvents()
    this.eventCenter.unsubscribeAll()

    this._slugToLineMap = null
    this._lineToSlugMap = null
    this._cachedSourceEditor = null
    this._lastToc = null
    this._lastTocSlugs.clear()
    this._outlineActiveFilters.clear()
    this._outlineCollapsedNodes.clear()
    this._persistentCurrentSlug = null
    this._persistentCurrentLine = -1
  }
}

/**
 * [ensureContainerDiv ensure container element is div]
 */
function getContainer(originContainer, options) {
  const { hideQuickInsertHint, spellcheckEnabled } = options
  const container = document.createElement('div')
  const rootDom = document.createElement('div')
  const attrs = originContainer.attributes
  // copy attrs from origin container to new div element
  Array.from(attrs).forEach((attr) => {
    container.setAttribute(attr.name, attr.value)
  })

  if (!hideQuickInsertHint) {
    container.classList.add('ag-show-quick-insert-hint')
  }

  container.setAttribute('contenteditable', true)
  container.setAttribute('autocorrect', false)
  container.setAttribute('autocomplete', 'off')
  // NOTE: The browser is not able to correct misspelled words words without
  // a custom implementation like in MarkText.
  container.setAttribute('spellcheck', !!spellcheckEnabled)
  container.appendChild(rootDom)
  originContainer.replaceWith(container)
  return container
}

export default Muya
