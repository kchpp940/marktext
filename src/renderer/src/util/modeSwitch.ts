import type { Cursor } from './index'
import { adjustCursor } from './index'

/**
 * Unified mode switch transaction payload for source code <-> Muya transitions.
 * Contains all state needed for a clean round-trip without content/cursor drift.
 */
export interface ModeSwitchTransaction {
  id: string
  markdown: string
  selection: {
    anchor: Cursor
    focus: Cursor
  }
  codeMirrorHistory?: unknown
  muyaHistory?: unknown
  blocks?: unknown
  timestamp: number
}

type GetLineFn = (line: number) => string | undefined
type LineCountFn = () => number

/**
 * Check if a line is a code block or math block fence.
 */
const isBlockFenceLine = (line: string | undefined): boolean => {
  if (typeof line !== 'string') return false
  return /^[ \t]*```/.test(line) || /^[ \t]*\$\$$/.test(line)
}

/**
 * Check if a line is inside a fenced code/math block.
 */
const isInsideFencedBlock = (
  lineIndex: number,
  getLine: GetLineFn,
  lineCount: number
): boolean => {
  let fenceCount = 0
  for (let i = 0; i < lineIndex && i < lineCount; i++) {
    const line = getLine(i)
    if (isBlockFenceLine(line)) {
      fenceCount++
    }
  }
  return fenceCount % 2 === 1
}

/**
 * Normalize markdown for Muya import.
 *
 * This does NOT modify user content at all. It exists as a boundary layer to
 * clearly define where mode-switch normalization could happen, but currently
 * performs zero transformations — preserving the user's exact content,
 * including trailing newlines (or lack thereof), blank lines inside blocks,
 * and all whitespace.
 *
 * The trailing newline behavior is intentionally NOT overridden here because
 * `adjustTrailingNewlines` in the editor store already handles file-level
 * newline policy based on user preferences.
 */
export const normalizeMarkdownForMuya = (markdown: string): string => {
  return markdown ?? ''
}

/**
 * Normalize markdown for CodeMirror import.
 *
 * Zero transformations — preserves the user's exact content.
 */
export const normalizeMarkdownForCodeMirror = (markdown: string): string => {
  return markdown ?? ''
}

/**
 * Smart cursor adjustment for mode switches.
 * Preserves selection integrity by:
 * 1. Only adjusting cursor when necessary (on fence lines)
 * 2. Keeping selection endpoints on content lines inside blocks
 * 3. Maintaining relative selection order
 */
const adjustCursorForModeSwitch = (
  cursor: Cursor,
  getLine: GetLineFn,
  lineCount: number
): Cursor => {
  const line = getLine(cursor.line)
  const preLine = getLine(cursor.line - 1)
  const nextLine = getLine(cursor.line + 1)

  if (isBlockFenceLine(line)) {
    if (typeof nextLine === 'string' && /\S/.test(nextLine)) {
      return { line: cursor.line + 1, ch: 0 }
    } else if (typeof preLine === 'string' && /\S/.test(preLine)) {
      return { line: cursor.line - 1, ch: preLine.length }
    }
  }

  const isInsideBlock = isInsideFencedBlock(cursor.line, getLine, lineCount)
  if (!isInsideBlock) {
    return adjustCursor(cursor, preLine, line, nextLine, getLine, lineCount)
  }

  const safeLine = Math.max(0, Math.min(cursor.line, lineCount - 1))
  const currentLineText = getLine(safeLine) || ''
  const safeCh = Math.max(0, Math.min(cursor.ch, currentLineText.length))

  return { line: safeLine, ch: safeCh }
}

/**
 * Create a complete mode switch transaction from CodeMirror state.
 * This centralizes all the logic for capturing state when switching FROM source mode.
 */
export const createTransactionFromCodeMirror = (
  id: string,
  getValue: () => string,
  getCursor: (which: 'anchor' | 'head') => Cursor,
  getLine: GetLineFn,
  lineCount: number,
  getHistory?: () => unknown
): ModeSwitchTransaction => {
  const markdown = normalizeMarkdownForMuya(getValue())

  const rawAnchor = getCursor('anchor')
  const rawFocus = getCursor('head')

  const anchor = adjustCursorForModeSwitch(rawAnchor, getLine, lineCount)
  const focus = adjustCursorForModeSwitch(rawFocus, getLine, lineCount)

  const selection = normalizeSelectionOrder(anchor, focus)

  return {
    id,
    markdown,
    selection,
    codeMirrorHistory: getHistory?.(),
    timestamp: Date.now()
  }
}

/**
 * Normalize selection so anchor is always before focus.
 * This matches Muya's expected selection format.
 */
const normalizeSelectionOrder = (
  anchor: Cursor,
  focus: Cursor
): { anchor: Cursor; focus: Cursor } => {
  if (!anchor || !focus) {
    return { anchor, focus }
  }

  const anchorBeforeFocus =
    anchor.line < focus.line ||
    (anchor.line === focus.line && anchor.ch <= focus.ch)

  if (anchorBeforeFocus) {
    return { anchor, focus }
  }

  return { anchor: focus, focus: anchor }
}

/**
 * Apply a mode switch transaction to restore state consistently.
 * Returns the normalized selection for Muya.
 */
export const applyTransactionToMuya = (
  transaction: ModeSwitchTransaction
): {
  markdown: string
  cursor: { focus: Cursor; anchor: Cursor }
  muyaIndexCursor: { focus: Cursor; anchor: Cursor }
  history: unknown
  blocks: unknown
} => {
  return {
    markdown: transaction.markdown,
    cursor: transaction.selection,
    muyaIndexCursor: transaction.selection,
    history: transaction.muyaHistory,
    blocks: transaction.blocks
  }
}

/**
 * Validate that a transaction has all required fields for a clean switch.
 */
export const isValidTransaction = (
  tx: unknown
): tx is ModeSwitchTransaction => {
  const transaction = tx as ModeSwitchTransaction | null | undefined
  return !!(
    transaction &&
    transaction.id &&
    typeof transaction.markdown === 'string' &&
    transaction.selection &&
    transaction.selection.anchor &&
    transaction.selection.focus
  )
}
