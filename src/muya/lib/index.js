import ContentState from './contentState'
import EventCenter from './eventHandler/event'
import MouseEvent from './eventHandler/mouseEvent'
import Clipboard from './eventHandler/clipboard'
import Keyboard from './eventHandler/keyboard'
import DragDrop from './eventHandler/dragDrop'
import Resize from './eventHandler/resize'
import ClickEvent from './eventHandler/clickEvent'
import ModeTransitionManager, { EditorMode } from './modeTransitionManager'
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

export { EditorMode }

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
    this.modeTransitionManager = new ModeTransitionManager(this, this.options.modeTransitionOptions)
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

    this._sessionSyncContent(markdown, cursor)

    eventCenter.dispatch('change', { markdown, wordCount, cursor, muyaIndexCursor, history, toc })
  }

  dispatchSelectionChange = (cursor) => {
    const selectionChanges = this.contentState.selectionChange(cursor)

    if (!this.container) return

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

    return null
  }

  getBlockContent(block, blockType) {
    const { type, functionType, children, headingStyle } = block

    switch (blockType) {
      case BLOCK_TYPES.HEADING: {
        const { text } = children[0]
        return headingStyle === 'setext'
          ? text.trim()
          : text.replace(/^\s*#{1,6}\s{1,}/, '').trim()
      }

      case BLOCK_TYPES.CODE: {
        const langInput = children.find(c => c.functionType === 'languageInput')
        const lang = langInput ? langInput.text || 'code' : 'code'
        return `[Code Block: ${lang}]`
      }

      case BLOCK_TYPES.MERMAID: {
        return '[Mermaid Diagram]'
      }

      case BLOCK_TYPES.TABLE: {
        const rows = children.filter(c => c.type === 'tr')
        const rowCount = rows.length
        const colCount = rows[0]?.children?.length || 0
        return `[Table: ${colCount}x${rowCount}]`
      }

      case BLOCK_TYPES.MATH: {
        return '[Math Block]'
      }

      case BLOCK_TYPES.IMAGE: {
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

  getTOC() {
    const blocks = this.contentState.getBlocks()
    const toc = []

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
            githubSlug: generateGithubSlug(content)
          })
        }

        if (block.children && block.children.length) {
          const hasInlineImage = block.children.some(
            c => c.functionType === 'image' || (c.type === 'span' && c.text && /!\[.*\]\(.*\)/.test(c.text))
          )
          if (hasInlineImage && !this.getBlockType(block)) {
            toc.push({
              content: '[Image]',
              lvl: 7,
              slug: block.key,
              type: BLOCK_TYPES.IMAGE,
              githubSlug: generateGithubSlug('[Image]')
            })
          }

          traverseBlocks(block.children)
        }
      }
    }

    traverseBlocks(blocks)

    return toc
  }

  getExtendedTOC(includeTypes = Object.values(BLOCK_TYPES)) {
    const toc = this.getTOC()
    return toc.filter(item => includeTypes.includes(item.type))
  }

  _internalSetSourceCodeMode(isSourceMode, cursor = null) {
    this.isSourceCodeMode = isSourceMode
    
    if (cursor && cursor.start) {
      this.lastCursorKey = cursor.start.key || cursor.start.muyaIndex
    }

    this.eventCenter.dispatch('sourceCodeModeChange', {
      mode: isSourceMode ? 'source' : 'preview',
      cursor: cursor || this.getCursor()
    })
  }

  setSourceCodeMode(isSourceMode, options = {}) {
    const targetMode = isSourceMode ? EditorMode.SOURCE : EditorMode.PREVIEW
    return this.modeTransitionManager.switchToMode(targetMode, options)
  }

  toggleSourceCodeMode(options = {}) {
    return this.modeTransitionManager.toggleMode(options)
  }

  isSourceCodeMode() {
    return this.modeTransitionManager.isSourceMode()
  }

  getCurrentMode() {
    return this.modeTransitionManager.getCurrentMode()
  }

  onModeChange(listener) {
    return this.modeTransitionManager.on('modeChange', listener)
  }

  onBeforeModeChange(listener) {
    return this.modeTransitionManager.on('beforeModeChange', listener)
  }

  onAfterModeChange(listener) {
    return this.modeTransitionManager.on('afterModeChange', listener)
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
    this.modeTransitionManager?.destroy()
    this._mutationObserver?.disconnect()
    this._mutationObserver = null
    this.eventCenter.detachAllDomEvents()
    this.eventCenter.unsubscribeAll()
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
