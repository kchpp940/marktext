export const EditorMode = Object.freeze({
  SOURCE: 'source',
  PREVIEW: 'preview'
})

export const TransitionPhase = Object.freeze({
  IDLE: 'idle',
  BEFORE: 'before',
  DURING: 'during',
  AFTER: 'after'
})

const DEFAULT_OPTIONS = Object.freeze({
  restoreCursor: true,
  restoreScroll: true,
  restoreHistory: true,
  syncContent: true,
  debounceMs: 0
})

class ModeTransitionManager {
  constructor (muya, options = {}) {
    this.muya = muya
    this.options = Object.assign({}, DEFAULT_OPTIONS, options)
    this.currentMode = EditorMode.PREVIEW
    this.phase = TransitionPhase.IDLE
    this.isTransitioning = false
    this.pendingTransition = null
    this.pendingSourceSnapshot = null
    this.listeners = new Map()
    this.transitionSnapshot = null
    this._debounceTimer = null
  }

  getCurrentMode () {
    return this.currentMode
  }

  isInMode (mode) {
    return this.currentMode === mode
  }

  isSourceMode () {
    return this.currentMode === EditorMode.SOURCE
  }

  isPreviewMode () {
    return this.currentMode === EditorMode.PREVIEW
  }

  on (event, listener) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set())
    }
    this.listeners.get(event).add(listener)
    return () => this.off(event, listener)
  }

  off (event, listener) {
    const eventListeners = this.listeners.get(event)
    if (eventListeners) {
      eventListeners.delete(listener)
    }
  }

  once (event, listener) {
    const onceWrapper = (...args) => {
      this.off(event, onceWrapper)
      listener(...args)
    }
    this.on(event, onceWrapper)
  }

  toggleMode (options = {}) {
    const targetMode = this.currentMode === EditorMode.SOURCE
      ? EditorMode.PREVIEW
      : EditorMode.SOURCE
    return this.switchToMode(targetMode, options)
  }

  switchToMode (targetMode, options = {}) {
    if (targetMode === this.currentMode && !options.force) {
      return Promise.resolve({ success: false, reason: 'already-in-mode', mode: targetMode })
    }

    if (this.isTransitioning) {
      this.pendingTransition = { targetMode, options }
      return Promise.resolve({ success: false, reason: 'transition-in-progress', pending: true })
    }

    return this._executeTransition(targetMode, options)
  }

  async _executeTransition (targetMode, options) {
    const transitionOptions = Object.assign({}, this.options, options)
    const previousMode = this.currentMode

    try {
      this.isTransitioning = true
      this.phase = TransitionPhase.BEFORE

      const snapshot = this._captureSnapshot(transitionOptions)
      this.transitionSnapshot = snapshot

      this._emit('beforeModeChange', {
        from: previousMode,
        to: targetMode,
        snapshot,
        options: transitionOptions
      })

      this.phase = TransitionPhase.DURING

      await this._performModeSwitch(targetMode, snapshot, transitionOptions)

      this.currentMode = targetMode

      this._emit('modeChange', {
        from: previousMode,
        to: targetMode,
        snapshot,
        options: transitionOptions
      })

      this.phase = TransitionPhase.AFTER

      await this._postTransitionRestore(targetMode, snapshot, transitionOptions)

      this._emit('afterModeChange', {
        from: previousMode,
        to: targetMode,
        snapshot,
        options: transitionOptions
      })

      return { success: true, from: previousMode, to: targetMode }
    } catch (error) {
      console.error('[ModeTransitionManager] Transition failed:', error)
      this._emit('transitionError', {
        from: previousMode,
        to: targetMode,
        error
      })
      return { success: false, error, from: previousMode, to: targetMode }
    } finally {
      this.isTransitioning = false
      this.phase = TransitionPhase.IDLE
      this.transitionSnapshot = null

      if (this.pendingTransition) {
        const pending = this.pendingTransition
        this.pendingTransition = null
        this.switchToMode(pending.targetMode, pending.options)
      }
    }
  }

  _captureSnapshot (options) {
    const { muya } = this
    const snapshot = {
      timestamp: Date.now(),
      content: null,
      scrollTop: null,
      cursor: null,
      history: null,
      blocks: null
    }

    if (options.syncContent) {
      try {
        snapshot.content = muya.markdown || muya.getMarkdown()
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to capture content:', e)
      }
    }

    if (options.restoreScroll) {
      try {
        snapshot.scrollTop = muya.container?.scrollTop ?? null
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to capture scroll position:', e)
      }
    }

    if (options.restoreCursor) {
      try {
        snapshot.cursor = muya.getCursor()
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to capture cursor:', e)
      }
    }

    if (options.restoreHistory) {
      try {
        snapshot.history = muya.getHistory()
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to capture history:', e)
      }
    }

    try {
      snapshot.blocks = muya.contentState?.getBlocks?.()
    } catch (e) {
      // Ignore
    }

    return snapshot
  }

  async _performModeSwitch (targetMode, snapshot, options) {
    const { muya } = this
    const isSourceMode = targetMode === EditorMode.SOURCE

    if (!isSourceMode && this.pendingSourceSnapshot) {
      const sourceSnapshot = this.pendingSourceSnapshot
      this.pendingSourceSnapshot = null

      if (sourceSnapshot.markdown && options.syncContent) {
        snapshot.content = sourceSnapshot.markdown
      }

      if (sourceSnapshot.muyaIndexCursor && options.restoreCursor) {
        snapshot.cursor = sourceSnapshot.muyaIndexCursor
      }

      if (typeof sourceSnapshot.scrollTop === 'number' && options.restoreScroll) {
        snapshot.scrollTop = sourceSnapshot.scrollTop
      }

      if (sourceSnapshot.history && options.restoreHistory) {
        snapshot.history = sourceSnapshot.history
      }
    }

    if (isSourceMode && options.syncContent && snapshot.content !== null) {
      try {
        muya.setMarkdown(snapshot.content)
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to sync content before entering source mode:', e)
      }
    }

    muya._internalSetSourceCodeMode(isSourceMode)

    await this._waitForRender()
  }

  async _postTransitionRestore (targetMode, snapshot, options) {
    const { muya } = this
    const isSourceMode = targetMode === EditorMode.SOURCE

    if (!isSourceMode && options.syncContent && snapshot.content !== null) {
      try {
        const muyaIndexCursor = options.restoreCursor && snapshot.cursor ? snapshot.cursor : null
        muya.setMarkdown(snapshot.content, null, true, muyaIndexCursor)
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to restore content from source mode:', e)
      }
      await this._waitForRender()
    }

    if (options.restoreHistory && snapshot.history) {
      try {
        muya.setHistory(snapshot.history)
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to restore history:', e)
      }
    }

    if (options.restoreScroll && snapshot.scrollTop !== null && muya.container) {
      try {
        muya.container.scrollTop = snapshot.scrollTop
        this._emit('scrollRestored', { scrollTop: snapshot.scrollTop })
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to restore scroll position:', e)
      }
    }

    if (options.restoreCursor && snapshot.cursor) {
      try {
        await this._waitForRender()
        muya.setCursor(snapshot.cursor)
        this._emit('cursorRestored', { cursor: snapshot.cursor })
      } catch (e) {
        console.warn('[ModeTransitionManager] Failed to restore cursor:', e)
      }
    }
  }

  _waitForRender () {
    return new Promise(resolve => {
      setTimeout(resolve, this.options.debounceMs || 0)
    })
  }

  _emit (event, data) {
    const eventListeners = this.listeners.get(event)
    if (!eventListeners || eventListeners.size === 0) {
      return
    }

    for (const listener of eventListeners) {
      try {
        listener(data)
      } catch (e) {
        console.error(`[ModeTransitionManager] Listener error for event "${event}":`, e)
      }
    }
  }

  setOptions (options) {
    Object.assign(this.options, options)
  }

  getSnapshot () {
    return this.transitionSnapshot
  }

  destroy () {
    this.listeners.clear()
    this.pendingTransition = null
    this.pendingSourceSnapshot = null
    this.transitionSnapshot = null
    if (this._debounceTimer) {
      clearTimeout(this._debounceTimer)
      this._debounceTimer = null
    }
  }
}

export default ModeTransitionManager
