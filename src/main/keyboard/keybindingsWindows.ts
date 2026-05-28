const keybindingsWindows: Map<string, string> = new Map([
  ['file.new-tab', 'Ctrl+T'],
  ['file.new-window', 'Ctrl+N'],
  ['file.open', 'Ctrl+O'],
  ['file.save', 'Ctrl+S'],
  ['file.save-as', 'Ctrl+Shift+S'],
  ['file.close-tab', 'Ctrl+W'],
  ['file.close-window', 'Ctrl+Shift+W'],
  ['file.quit', 'Ctrl+Q'],

  ['edit.undo', 'Ctrl+Z'],
  ['edit.redo', 'Ctrl+Shift+Z'],
  ['edit.cut', 'Ctrl+X'],
  ['edit.copy', 'Ctrl+C'],
  ['edit.paste', 'Ctrl+V'],
  ['edit.select-all', 'Ctrl+A'],
  ['edit.find', 'Ctrl+F'],
  ['edit.replace', 'Ctrl+H'],

  ['view.toggle-sidebar', 'Ctrl+B'],
  ['view.toggle-tabbar', 'Ctrl+Alt+B'],
  ['view.zoom-in', 'Ctrl+='],
  ['view.zoom-out', 'Ctrl+-'],
  ['view.zoom-reset', 'Ctrl+0'],
  ['view.full-screen', 'F11'],
  ['view.reload', 'Ctrl+R'],
  ['view.command-palette', 'Ctrl+Shift+P'],
  ['view.asset-panel', 'Ctrl+Shift+A'],

  ['window.minimize', 'Ctrl+M'],
  ['window.toggle-devtools', 'Ctrl+Shift+I'],

  ['settings.open', 'Ctrl+,'],

  ['file.export-pdf', 'Ctrl+Shift+E'],
  ['file.export-html', 'Ctrl+Alt+E'],
  ['file.export-preset-manager', '']
])

export default keybindingsWindows
