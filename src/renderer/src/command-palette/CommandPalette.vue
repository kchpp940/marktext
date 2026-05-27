<template>
  <Teleport to="body">
    <div
      v-if="isOpen"
      class="command-palette-overlay"
      @click.self="close"
    >
      <div class="command-palette-modal" role="dialog" aria-modal="true">
        <div class="command-palette-header">
          <svg class="command-palette-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.35-4.35" />
          </svg>
          <input
            ref="searchInput"
            v-model="searchQuery"
            type="text"
            class="command-palette-input"
            placeholder="Type a command or search..."
            @keydown.down.prevent="selectNext"
            @keydown.up.prevent="selectPrevious"
            @keydown.enter.prevent="executeSelected"
            @keydown.escape.prevent="close"
          />
          <kbd class="command-palette-hint">Esc</kbd>
        </div>

        <div class="command-palette-results" v-if="results.length > 0">
          <div
            v-for="(result, index) in results"
            :key="result.metadata.id"
            class="command-palette-item"
            :class="{
              'is-selected': index === selectedIndex,
              'is-disabled': !result.metadata.isAvailable
            }"
            @click="executeResult(result)"
            @mouseenter="selectedIndex = index"
          >
            <div class="command-palette-item-main">
              <span class="command-palette-item-name">{{ result.metadata.name }}</span>
              <span class="command-palette-item-category" v-if="result.metadata.category">
                {{ result.metadata.category }}
              </span>
            </div>
            <div class="command-palette-item-meta">
              <span class="command-palette-item-menu-path" v-if="result.metadata.menuPath">
                {{ result.metadata.menuPath.join(' > ') }}
              </span>
              <kbd class="command-palette-item-accelerator" v-if="result.metadata.accelerator">
                {{ formatAccelerator(result.metadata.accelerator) }}
              </kbd>
            </div>
            <div class="command-palette-item-description" v-if="result.metadata.description">
              {{ result.metadata.description }}
            </div>
            <div class="command-palette-item-disabled-reason" v-if="!result.metadata.isAvailable && result.metadata.disabledReason">
              {{ result.metadata.disabledReason }}
            </div>
            <div class="command-palette-item-badges">
              <span v-for="field in result.matchFields" :key="field" class="command-palette-badge">
                {{ getBadgeLabel(field) }}
              </span>
            </div>
          </div>
        </div>

        <div class="command-palette-empty" v-else-if="searchQuery && !isLoading">
          <p>No commands found matching "{{ searchQuery }}"</p>
        </div>

        <div class="command-palette-empty" v-else-if="isLoading">
          <p>Loading commands...</p>
        </div>

        <div class="command-palette-footer">
          <span class="command-palette-footer-item">
            <kbd>↑↓</kbd> Navigate
          </span>
          <span class="command-palette-footer-item">
            <kbd>↵</kbd> Execute
          </span>
          <span class="command-palette-footer-item">
            <kbd>Esc</kbd> Close
          </span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { ref, watch, nextTick, onMounted, onUnmounted } from 'vue'
import type { CommandSearchResult } from './types'
import { commandPaletteService } from './service'

const isOpen = ref(false)
const searchQuery = ref('')
const results = ref<CommandSearchResult[]>([])
const selectedIndex = ref(0)
const isLoading = ref(false)
const searchInput = ref<HTMLInputElement | null>(null)

let debounceTimer: ReturnType<typeof setTimeout> | null = null

const searchCommands = async (query: string) => {
  isLoading.value = true
  try {
    results.value = await commandPaletteService.searchCommands(query)
    selectedIndex.value = 0
  } catch (error) {
    console.error('Failed to search commands:', error)
    results.value = []
  } finally {
    isLoading.value = false
  }
}

const loadRecentCommands = async () => {
  isLoading.value = true
  try {
    results.value = await commandPaletteService.getRecentCommands()
    selectedIndex.value = 0
  } catch (error) {
    console.error('Failed to load recent commands:', error)
    results.value = []
  } finally {
    isLoading.value = false
  }
}

watch(searchQuery, (newQuery) => {
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }

  const trimmedQuery = newQuery.trim()
  if (!trimmedQuery) {
    loadRecentCommands()
    return
  }

  debounceTimer = setTimeout(() => {
    searchCommands(trimmedQuery)
  }, 100)
})

const open = () => {
  isOpen.value = true
  searchQuery.value = ''
  loadRecentCommands()
  nextTick(() => {
    searchInput.value?.focus()
  })
}

const close = () => {
  isOpen.value = false
  searchQuery.value = ''
  results.value = []
}

const toggle = () => {
  if (isOpen.value) {
    close()
  } else {
    open()
  }
}

const selectNext = () => {
  if (results.value.length === 0) return
  selectedIndex.value = (selectedIndex.value + 1) % results.value.length
}

const selectPrevious = () => {
  if (results.value.length === 0) return
  selectedIndex.value = (selectedIndex.value - 1 + results.value.length) % results.value.length
}

const executeResult = async (result: CommandSearchResult) => {
  if (!result.metadata.isAvailable) return

  try {
    await commandPaletteService.executeCommand(result.metadata.id)
    close()
  } catch (error) {
    console.error('Failed to execute command:', error)
  }
}

const executeSelected = () => {
  const selected = results.value[selectedIndex.value]
  if (selected) {
    executeResult(selected)
  }
}

const formatAccelerator = (accelerator: string): string => {
  const isMac = process.platform === 'darwin'
  return accelerator
    .replace(/CmdOrCtrl|CommandOrControl/g, isMac ? '⌘' : 'Ctrl')
    .replace(/Cmd|Command/g, '⌘')
    .replace(/Ctrl|Control/g, 'Ctrl')
    .replace(/Alt|Option/g, isMac ? '⌥' : 'Alt')
    .replace(/Shift/g, isMac ? '⇧' : 'Shift')
    .replace(/Meta|Super/g, isMac ? '⌘' : 'Win')
    .replace(/\+/g, '')
}

const getBadgeLabel = (field: string): string => {
  const labels: Record<string, string> = {
    name: 'Name',
    id: 'ID',
    description: 'Description',
    menuPath: 'Menu',
    accelerator: 'Shortcut',
    tags: 'Tag',
    recent: 'Recent'
  }
  return labels[field] || field
}

const handleKeydown = (event: KeyboardEvent) => {
  const isMac = process.platform === 'darwin'
  const modifier = isMac ? event.metaKey : event.ctrlKey

  if (modifier && event.shiftKey && event.key.toLowerCase() === 'p') {
    event.preventDefault()
    toggle()
  }

  if (event.key === 'Escape' && isOpen.value) {
    close()
  }
}

const handleIpcMessage = (event: MessageEvent) => {
  if (event.data?.channel === 'mt::toggle-command-palette') {
    toggle()
  }
}

onMounted(() => {
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('message', handleIpcMessage)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('message', handleIpcMessage)
  if (debounceTimer) {
    clearTimeout(debounceTimer)
  }
})

defineExpose({
  open,
  close,
  toggle
})
</script>

<style scoped>
.command-palette-overlay {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding-top: 15vh;
  z-index: 9999;
  animation: fadeIn 0.15s ease-out;
}

@keyframes fadeIn {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}

.command-palette-modal {
  width: 100%;
  max-width: 640px;
  background: var(--command-palette-bg, #ffffff);
  border-radius: 12px;
  box-shadow: 0 24px 48px rgba(0, 0, 0, 0.3);
  overflow: hidden;
  animation: slideIn 0.2s ease-out;
}

.dark .command-palette-modal {
  background: var(--command-palette-bg-dark, #1e1e1e);
}

@keyframes slideIn {
  from {
    opacity: 0;
    transform: translateY(-20px) scale(0.98);
  }
  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

.command-palette-header {
  display: flex;
  align-items: center;
  padding: 16px;
  border-bottom: 1px solid var(--command-palette-border, #e5e5e5);
  gap: 12px;
}

.dark .command-palette-header {
  border-bottom-color: var(--command-palette-border-dark, #333333);
}

.command-palette-icon {
  width: 20px;
  height: 20px;
  color: var(--command-palette-text-muted, #999999);
  flex-shrink: 0;
}

.command-palette-input {
  flex: 1;
  border: none;
  outline: none;
  font-size: 16px;
  background: transparent;
  color: var(--command-palette-text, #333333);
  font-family: inherit;
}

.dark .command-palette-input {
  color: var(--command-palette-text-dark, #e0e0e0);
}

.command-palette-input::placeholder {
  color: var(--command-palette-text-muted, #999999);
}

.command-palette-hint {
  padding: 4px 8px;
  background: var(--command-palette-badge-bg, #f0f0f0);
  border-radius: 4px;
  font-size: 12px;
  color: var(--command-palette-text-muted, #999999);
  font-family: monospace;
}

.dark .command-palette-hint {
  background: var(--command-palette-badge-bg-dark, #2d2d2d);
  color: var(--command-palette-text-muted-dark, #888888);
}

.command-palette-results {
  max-height: 400px;
  overflow-y: auto;
}

.command-palette-item {
  padding: 12px 16px;
  cursor: pointer;
  border-bottom: 1px solid var(--command-palette-border-light, #f0f0f0);
  transition: background-color 0.1s ease;
}

.dark .command-palette-item {
  border-bottom-color: var(--command-palette-border-dark-light, #2a2a2a);
}

.command-palette-item:last-child {
  border-bottom: none;
}

.command-palette-item.is-selected {
  background: var(--command-palette-selected-bg, #f5f5f5);
}

.dark .command-palette-item.is-selected {
  background: var(--command-palette-selected-bg-dark, #2d2d2d);
}

.command-palette-item.is-disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.command-palette-item-main {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 4px;
}

.command-palette-item-name {
  font-weight: 500;
  color: var(--command-palette-text, #333333);
}

.dark .command-palette-item-name {
  color: var(--command-palette-text-dark, #e0e0e0);
}

.command-palette-item-category {
  font-size: 12px;
  padding: 2px 8px;
  background: var(--command-palette-category-bg, #e8f4fd);
  color: var(--command-palette-category-text, #0066cc);
  border-radius: 4px;
}

.dark .command-palette-item-category {
  background: var(--command-palette-category-bg-dark, #1a365d);
  color: var(--command-palette-category-text-dark, #60a5fa);
}

.command-palette-item-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.command-palette-item-menu-path {
  font-size: 12px;
  color: var(--command-palette-text-muted, #999999);
}

.dark .command-palette-item-menu-path {
  color: var(--command-palette-text-muted-dark, #888888);
}

.command-palette-item-accelerator {
  font-family: monospace;
  font-size: 12px;
  padding: 2px 6px;
  background: var(--command-palette-accelerator-bg, #f0f0f0);
  border-radius: 4px;
  color: var(--command-palette-text-muted, #666666);
}

.dark .command-palette-item-accelerator {
  background: var(--command-palette-accelerator-bg-dark, #333333);
  color: var(--command-palette-text-muted-dark, #aaa);
}

.command-palette-item-description {
  font-size: 13px;
  color: var(--command-palette-text-muted, #666666);
  margin-bottom: 4px;
}

.dark .command-palette-item-description {
  color: var(--command-palette-text-muted-dark, #888888);
}

.command-palette-item-disabled-reason {
  font-size: 12px;
  color: var(--command-palette-error, #dc2626);
  margin-bottom: 4px;
}

.dark .command-palette-item-disabled-reason {
  color: var(--command-palette-error-dark, #f87171);
}

.command-palette-item-badges {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.command-palette-badge {
  font-size: 10px;
  padding: 2px 6px;
  background: var(--command-palette-badge-bg, #e5e5e5);
  border-radius: 3px;
  color: var(--command-palette-text-muted, #666666);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.dark .command-palette-badge {
  background: var(--command-palette-badge-bg-dark, #333333);
  color: var(--command-palette-text-muted-dark, #888888);
}

.command-palette-empty {
  padding: 48px 24px;
  text-align: center;
  color: var(--command-palette-text-muted, #999999);
}

.dark .command-palette-empty {
  color: var(--command-palette-text-muted-dark, #666666);
}

.command-palette-footer {
  display: flex;
  gap: 16px;
  padding: 12px 16px;
  border-top: 1px solid var(--command-palette-border, #e5e5e5);
  background: var(--command-palette-footer-bg, #fafafa);
}

.dark .command-palette-footer {
  border-top-color: var(--command-palette-border-dark, #333333);
  background: var(--command-palette-footer-bg-dark, #1a1a1a);
}

.command-palette-footer-item {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--command-palette-text-muted, #666666);
}

.dark .command-palette-footer-item {
  color: var(--command-palette-text-muted-dark, #888888);
}

.command-palette-footer-item kbd {
  padding: 2px 6px;
  background: var(--command-palette-badge-bg, #e5e5e5);
  border-radius: 3px;
  font-family: monospace;
  font-size: 11px;
}

.dark .command-palette-footer-item kbd {
  background: var(--command-palette-badge-bg-dark, #333333);
}
</style>
