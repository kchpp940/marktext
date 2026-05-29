#!/usr/bin/env node

const fs = require('fs')
const path = require('path')

const PROJECT_ROOT = path.resolve(__dirname, '..')
const PACKAGE_JSON_PATH = path.join(PROJECT_ROOT, 'package.json')
const NODE_MODULES_PATH = path.join(PROJECT_ROOT, 'node_modules')
const RESOURCES_PATH = path.join(PROJECT_ROOT, 'resources')
const MAIN_ENTRY_SOURCE = path.join(PROJECT_ROOT, 'src', 'main', 'app', 'index.ts')
const STYLE_MANIFEST_PATH = path.join(PROJECT_ROOT, 'src', 'common', 'styleManifest.json')
const MUYA_STYLE_REGISTRY_PATH = path.join(PROJECT_ROOT, 'src', 'muya', 'lib', 'utils', 'styleRegistry.js')

function getBuildOutputConfig() {
  const pkg = JSON.parse(fs.readFileSync(PACKAGE_JSON_PATH, 'utf-8'))
  const mainEntry = pkg.main
  if (!mainEntry) {
    return null
  }
  const mainEntryNormalized = mainEntry.replace(/^\.\//, '')
  const buildOutputDir = path.dirname(mainEntryNormalized)
  const mainFileName = path.basename(mainEntryNormalized)

  return {
    mainEntry,
    buildOutputDir,
    buildOutputPath: path.join(PROJECT_ROOT, buildOutputDir),
    distPath: path.join(PROJECT_ROOT, buildOutputDir.split(path.sep)[0]),
    mainFileName,
    expectedArtifacts: [
      { fileName: mainFileName, desc: '主进程构建产物' },
      { fileName: 'preload.js', desc: '预加载脚本' },
      { fileName: 'package.json', desc: '构建产物 package.json' }
    ]
  }
}

const REQUIRED_SOURCE_FILES = [
  { path: 'src/main/app/index.ts', desc: '主进程入口文件' },
  { path: 'src/main/menu/templates.ts', desc: '菜单模板' },
  { path: 'src/main/menu/menuManager.ts', desc: '菜单管理器' },
  { path: 'src/main/keyboard/shortcutHandler.ts', desc: '快捷键处理器' },
  { path: 'src/main/keyboard/keybindingsDarwin.ts', desc: 'macOS 键绑定' },
  { path: 'src/main/keyboard/keybindingsLinux.ts', desc: 'Linux 键绑定' },
  { path: 'src/main/keyboard/keybindingsWindows.ts', desc: 'Windows 键绑定' },
  { path: 'src/main/session/sessionService.ts', desc: '会话服务' },
  { path: 'src/common/styleManifest.json', desc: '静态资源清单' },
  { path: 'src/common/keybinding/registry.ts', desc: '键绑定注册表' },
  { path: 'src/muya/lib/utils/styleRegistry.js', desc: 'Muya 样式注册表' },
  { path: 'src/muya/lib/config/index.js', desc: 'Muya 配置' },
  { path: 'src/renderer/src/store/index.ts', desc: '渲染进程状态管理入口' },
  { path: 'src/renderer/src/services/styleRegistry.ts', desc: '渲染进程样式服务' }
]

const REQUIRED_RESOURCE_FILES = [
  { path: 'resources/icon.png', desc: '应用图标 PNG', optional: true },
  { path: 'resources/icon.icns', desc: 'macOS 图标 ICNS', optional: true },
  { path: 'resources/icon.ico', desc: 'Windows 图标 ICO', optional: true }
]

const LOCK_FILES = [
  { name: 'package-lock.json', pkgManager: 'npm', installCmd: 'npm install' },
  { name: 'yarn.lock', pkgManager: 'yarn', installCmd: 'yarn install' },
  { name: 'pnpm-lock.yaml', pkgManager: 'pnpm', installCmd: 'pnpm install' }
]

const CONFIG = {
  expectedNodeVersion: '>=14.0.0',
  supportedPlatforms: ['darwin', 'linux', 'win32'],
  supportedArchs: ['x64', 'arm64'],
  security: {
    forbidNodeIntegration: true,
    requireContextIsolation: true,
    requireSandbox: true,
    forbidWebview: true,
    forbidNavigation: true,
    requireWindowOpenHandler: true
  }
}

class CheckResult {
  constructor() {
    this.passed = []
    this.errors = []
  }

  addPass(message) {
    this.passed.push({ message })
  }

  addError(message, fixAction = null, fixCommand = null) {
    this.errors.push({ message, fixAction, fixCommand })
  }

  hasErrors() {
    return this.errors.length > 0
  }

  merge(other) {
    this.passed.push(...other.passed)
    this.errors.push(...other.errors)
  }
}

function printSectionHeader(title) {
  console.log(`\n${'='.repeat(70)}`)
  console.log(`  ${title}`)
  console.log(`${'='.repeat(70)}\n`)
}

function printResult(result) {
  for (const p of result.passed) {
    console.log(`  ✅ ${p.message}`)
  }
  for (const e of result.errors) {
    console.log(`  ❌ ${e.message}`)
    if (e.fixAction) {
      console.log(`     🔧 修复: ${e.fixAction}`)
    }
    if (e.fixCommand) {
      console.log(`     💻 命令: ${e.fixCommand}`)
    }
  }
}

function readJsonFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return null
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  } catch (e) {
    return null
  }
}

function fileExists(filePath) {
  return fs.existsSync(filePath)
}

function directoryExists(dirPath) {
  return fs.existsSync(dirPath) && fs.statSync(dirPath).isDirectory()
}

function checkPackageJson() {
  const result = new CheckResult()
  const pkg = readJsonFile(PACKAGE_JSON_PATH)

  if (!pkg) {
    result.addError(
      'package.json 文件不存在或格式无效',
      '在项目根目录创建有效的 package.json 文件',
      'npm init'
    )
    return result
  }

  const requiredFields = ['name', 'version', 'description', 'main', 'engines']
  for (const field of requiredFields) {
    if (!pkg[field]) {
      result.addError(
        `package.json 缺少必需字段: ${field}`,
        `在 package.json 中添加 "${field}" 字段`
      )
    }
  }

  if (pkg.version) {
    result.addPass(`应用名称: ${pkg.name}`)
    result.addPass(`版本号: ${pkg.version}`)

    const semverRegex = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/
    if (!semverRegex.test(pkg.version)) {
      result.addError(
        `版本号格式无效: ${pkg.version}`,
        '使用语义化版本号格式 MAJOR.MINOR.PATCH，例如: 1.0.0',
        'npm version patch'
      )
    } else {
      result.addPass('版本号格式符合语义化规范')
    }

    const preReleaseTags = ['alpha', 'beta', 'rc', 'pre']
    const hasPreRelease = preReleaseTags.some(tag => pkg.version.includes(tag))
    if (hasPreRelease) {
      result.addError(
        `当前版本为预发布版本，不能用于正式发布: ${pkg.version}`,
        '移除预发布标签后再进行发布',
        'npm version minor'
      )
    }
  }

  if (pkg.main) {
    result.addPass(`入口文件配置: ${pkg.main}`)
    const buildConfig = getBuildOutputConfig()
    if (buildConfig) {
      result.addPass(`构建输出目录: ${buildConfig.buildOutputDir}`)
    }
  }

  if (pkg.engines && pkg.engines.node) {
    if (pkg.engines.node === CONFIG.expectedNodeVersion) {
      result.addPass(`Node.js 版本要求正确: ${pkg.engines.node}`)
    } else {
      result.addError(
        `Node.js 版本要求不正确: ${pkg.engines.node}`,
        `将 engines.node 设置为 ${CONFIG.expectedNodeVersion}`
      )
    }
  }

  const requiredScripts = ['prebuild', 'prepack', 'prepublishOnly']
  for (const script of requiredScripts) {
    if (!pkg.scripts || !pkg.scripts[script]) {
      result.addError(
        `package.json 缺少必需的脚本: ${script}`,
        `在 scripts 中添加 "${script}": "npm run preflight-${script}"`
      )
    }
  }

  if (pkg.scripts && pkg.scripts['preflight-check']) {
    result.addPass('preflight-check 脚本已配置')
  } else {
    result.addError(
      'package.json 缺少 preflight-check 脚本',
      '在 scripts 中添加 "preflight-check": "node scripts/preflight-check.js"'
    )
  }

  return result
}

function checkLockFile() {
  const result = new CheckResult()

  const foundLockFiles = LOCK_FILES.filter(lf => fileExists(path.join(PROJECT_ROOT, lf.name)))

  if (foundLockFiles.length === 0) {
    result.addError(
      '未找到任何依赖锁文件',
      '使用 npm/yarn/pnpm 安装依赖以生成锁文件',
      'npm install'
    )
    return result
  }

  if (foundLockFiles.length > 1) {
    const names = foundLockFiles.map(f => f.name).join(', ')
    result.addError(
      `检测到多个包管理器锁文件: ${names}`,
      '只保留一种包管理器的锁文件，删除其他不需要的锁文件',
      `rm ${foundLockFiles.slice(1).map(f => f.name).join(' ')}`
    )
    return result
  }

  const lockFile = foundLockFiles[0]
  result.addPass(`使用包管理器: ${lockFile.pkgManager}`)
  result.addPass(`锁文件存在: ${lockFile.name}`)

  const lockFilePath = path.join(PROJECT_ROOT, lockFile.name)
  const lockStats = fs.statSync(lockFilePath)
  if (lockStats.size === 0) {
    result.addError(
      `锁文件为空: ${lockFile.name}`,
      '重新安装依赖以生成有效的锁文件',
      lockFile.installCmd
    )
  } else {
    result.addPass(`锁文件大小: ${(lockStats.size / 1024).toFixed(2)} KB`)
  }

  return result
}

function checkLockFileAndDependencies() {
  const result = new CheckResult()

  const lockCheck = checkLockFile()
  result.merge(lockCheck)

  if (lockCheck.hasErrors()) {
    return result
  }

  const foundLockFiles = LOCK_FILES.filter(lf => fileExists(path.join(PROJECT_ROOT, lf.name)))
  const lockFile = foundLockFiles[0]

  if (!directoryExists(NODE_MODULES_PATH)) {
    result.addError(
      'node_modules 目录不存在',
      '安装项目依赖',
      lockFile.installCmd
    )
    return result
  }
  result.addPass('node_modules 目录存在')

  const pkg = readJsonFile(PACKAGE_JSON_PATH)
  if (pkg && pkg.dependencies) {
    const deps = Object.keys(pkg.dependencies)
    const missingDeps = []
    for (const dep of deps) {
      if (!directoryExists(path.join(NODE_MODULES_PATH, dep))) {
        missingDeps.push(dep)
      }
    }
    if (missingDeps.length > 0) {
      result.addError(
        `缺少生产依赖: ${missingDeps.join(', ')}`,
        '安装缺失的依赖包',
        lockFile.installCmd
      )
    } else {
      result.addPass(`所有 ${deps.length} 个生产依赖已安装`)
    }
  }

  if (pkg && pkg.devDependencies) {
    const devDeps = Object.keys(pkg.devDependencies)
    const missingDevDeps = []
    for (const dep of devDeps) {
      if (!directoryExists(path.join(NODE_MODULES_PATH, dep))) {
        missingDevDeps.push(dep)
      }
    }
    if (missingDevDeps.length > 0) {
      result.addError(
        `缺少开发依赖: ${missingDevDeps.join(', ')}`,
        '安装缺失的开发依赖包',
        lockFile.installCmd
      )
    } else {
      result.addPass(`所有 ${devDeps.length} 个开发依赖已安装`)
    }
  }

  if (pkg && pkg.dependencies && !pkg.dependencies.electron) {
    result.addError(
      '缺少 Electron 依赖',
      '在 package.json 中添加 electron 依赖',
      'npm install electron --save-dev'
    )
  } else if (pkg && pkg.dependencies && pkg.dependencies.electron) {
    result.addPass(`Electron 依赖版本: ${pkg.dependencies.electron}`)
  }

  return result
}

function checkSourceFiles() {
  const result = new CheckResult()

  for (const file of REQUIRED_SOURCE_FILES) {
    const fullPath = path.join(PROJECT_ROOT, file.path)
    if (!fileExists(fullPath)) {
      result.addError(
        `缺少源代码文件: ${file.path} (${file.desc})`,
        `创建或恢复 ${file.path} 文件`
      )
    } else {
      const stats = fs.statSync(fullPath)
      if (stats.size === 0) {
        result.addError(
          `源代码文件为空: ${file.path}`,
          `检查并恢复 ${file.path} 文件内容`
        )
      }
    }
  }

  const existingFiles = REQUIRED_SOURCE_FILES.filter(f => fileExists(path.join(PROJECT_ROOT, f.path)))
  result.addPass(`源代码文件检查: ${existingFiles.length}/${REQUIRED_SOURCE_FILES.length} 个文件存在`)

  return result
}

function checkElectronPlatformConfig() {
  const result = new CheckResult()

  result.addPass(`支持的目标平台: ${CONFIG.supportedPlatforms.join(', ')}`)
  result.addPass(`支持的目标架构: ${CONFIG.supportedArchs.join(', ')}`)

  const keybindingFiles = {
    darwin: 'src/main/keyboard/keybindingsDarwin.ts',
    linux: 'src/main/keyboard/keybindingsLinux.ts',
    win32: 'src/main/keyboard/keybindingsWindows.ts'
  }

  for (const [platform, filePath] of Object.entries(keybindingFiles)) {
    const fullPath = path.join(PROJECT_ROOT, filePath)
    if (!fileExists(fullPath)) {
      result.addError(
        `缺少 ${platform} 平台的键绑定配置: ${filePath}`,
        `创建 ${filePath} 并定义平台快捷键映射`
      )
    }
  }

  const keybindingSets = []
  for (const [platform, filePath] of Object.entries(keybindingFiles)) {
    const fullPath = path.join(PROJECT_ROOT, filePath)
    if (fileExists(fullPath)) {
      const content = fs.readFileSync(fullPath, 'utf-8')
      const commandMatch = content.match(/\[(['"])(.*?)\1\s*,\s*(['"])/g)
      if (commandMatch) {
        const commands = commandMatch.map(m => m.match(/\[(['"])(.*?)\1/)[2])
        keybindingSets.push({ platform, commands: new Set(commands), count: commands.length })
      }
    }
  }

  if (keybindingSets.length === 3) {
    result.addPass(`各平台键绑定数量: ${keybindingSets.map(k => `${k.platform}: ${k.count}`).join(', ')}`)

    const baseCommands = keybindingSets[0].commands
    for (let i = 1; i < keybindingSets.length; i++) {
      const other = keybindingSets[i]
      const missing = [...baseCommands].filter(cmd => !other.commands.has(cmd))
      const extra = [...other.commands].filter(cmd => !baseCommands.has(cmd))

      if (missing.length > 0) {
        result.addError(
          `${other.platform} 平台缺少命令绑定: ${missing.join(', ')}`,
          `在 ${keybindingFiles[other.platform]} 中添加这些命令的键绑定`
        )
      }
      if (extra.length > 0) {
        result.addError(
          `${other.platform} 平台有不一致的命令绑定: ${extra.join(', ')}`,
          `在 ${keybindingFiles[keybindingSets[0].platform]} 中也添加这些命令，或从 ${keybindingFiles[other.platform]} 中移除`
        )
      }
    }
    result.addPass('各平台键绑定命令集一致性检查通过')
  }

  return result
}

function checkMuyaAssets() {
  const result = new CheckResult()

  const muyaLibPath = path.join(PROJECT_ROOT, 'src', 'muya', 'lib')
  if (!directoryExists(muyaLibPath)) {
    result.addError(
      'Muya 库目录不存在: src/muya/lib',
      '恢复 Muya 库目录结构'
    )
    return result
  }
  result.addPass('Muya 库目录存在')

  const muyaRequiredSubdirs = ['config', 'parser', 'ui', 'utils']
  for (const subdir of muyaRequiredSubdirs) {
    const fullPath = path.join(muyaLibPath, subdir)
    if (!directoryExists(fullPath)) {
      result.addError(
        `缺少 Muya 子目录: src/muya/lib/${subdir}`,
        `恢复 src/muya/lib/${subdir} 目录`
      )
    }
  }

  const muyaRequiredFiles = [
    { path: 'src/muya/lib/index.js', desc: 'Muya 主入口' },
    { path: 'src/muya/lib/utils/styleRegistry.js', desc: 'Muya 样式注册表' },
    { path: 'src/muya/lib/utils/exportHtml.js', desc: 'Muya HTML 导出工具' },
    { path: 'src/muya/lib/config/index.js', desc: 'Muya 配置' }
  ]

  for (const file of muyaRequiredFiles) {
    const fullPath = path.join(PROJECT_ROOT, file.path)
    if (!fileExists(fullPath)) {
      result.addError(
        `缺少 Muya 文件: ${file.path} (${file.desc})`,
        `恢复 ${file.path} 文件`
      )
    }
  }

  const existingMuyaFiles = muyaRequiredFiles.filter(f => fileExists(path.join(PROJECT_ROOT, f.path)))
  result.addPass(`Muya 核心文件检查: ${existingMuyaFiles.length}/${muyaRequiredFiles.length} 个文件存在`)

  return result
}

function checkStaticResources() {
  const result = new CheckResult()

  const manifest = readJsonFile(STYLE_MANIFEST_PATH)
  if (!manifest) {
    result.addError(
      'styleManifest.json 文件不存在或格式无效',
      '创建或恢复 src/common/styleManifest.json 文件'
    )
    return result
  }

  result.addPass(`资源清单版本: ${manifest.version}`)

  if (!fileExists(MUYA_STYLE_REGISTRY_PATH)) {
    result.addError(
      'Muya 样式注册表文件不存在',
      `创建或恢复 ${MUYA_STYLE_REGISTRY_PATH} 文件`
    )
    return result
  }

  function parseMuyaStyleNames(content) {
    const styles = {}
    const matchers = [
      { key: 'required', pattern: /MUYA_REQUIRED_STYLES\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/ },
      { key: 'preview', pattern: /MUYA_PREVIEW_STYLES\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/ },
      { key: 'export', pattern: /MUYA_EXPORT_STYLES\s*=\s*Object\.freeze\(\[([\s\S]*?)\]\)/ }
    ]
    for (const { key, pattern } of matchers) {
      const match = content.match(pattern)
      if (match) {
        styles[key] = match[1]
          .split(',')
          .map(s => s.trim().replace(/['"]/g, ''))
          .filter(Boolean)
      }
    }
    return styles
  }

  function arraysEqual(a, b) {
    return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
  }

  const muyaRegistryContent = fs.readFileSync(MUYA_STYLE_REGISTRY_PATH, 'utf-8')
  const muyaStyles = parseMuyaStyleNames(muyaRegistryContent)

  const checkLists = [
    { manifestKey: 'requiredStyles', muyaKey: 'required', name: '必选样式' },
    { manifestKey: 'previewStyles', muyaKey: 'preview', name: '预览样式' },
    { manifestKey: 'exportStyles', muyaKey: 'export', name: '导出样式' }
  ]

  for (const { manifestKey, muyaKey, name } of checkLists) {
    const manifestList = manifestKey === 'requiredStyles'
      ? Object.keys(manifest[manifestKey] || {})
      : (manifest[manifestKey] || [])
    const muyaList = muyaStyles[muyaKey] || []

    if (!arraysEqual(manifestList, muyaList)) {
      result.addError(
        `${name}不匹配: 清单[${manifestList.join(', ')}] vs Muya[${muyaList.join(', ')}]`,
        '保持 styleManifest.json 和 styleRegistry.js 中的样式列表一致'
      )
    } else {
      result.addPass(`${name}匹配: ${manifestList.length} 个样式`)
    }
  }

  const mermaidThemes = Object.keys(manifest.mermaidThemes || {})
  if (mermaidThemes.length === 0) {
    result.addError(
      '未定义 Mermaid 主题',
      '在 styleManifest.json 的 mermaidThemes 字段中定义至少一个主题'
    )
  } else {
    result.addPass(`Mermaid 主题配置: ${mermaidThemes.length} 个主题 (${mermaidThemes.join(', ')})`)
  }

  return result
}

function checkIconsAndResources() {
  const result = new CheckResult()

  if (!directoryExists(RESOURCES_PATH)) {
    result.addError(
      'resources 目录不存在',
      '创建 resources 目录用于存放应用图标等资源',
      'mkdir -p resources'
    )
    return result
  }
  result.addPass('resources 目录存在')

  for (const file of REQUIRED_RESOURCE_FILES) {
    const fullPath = path.join(PROJECT_ROOT, file.path)
    if (!fileExists(fullPath)) {
      if (file.optional) {
        result.addError(
          `缺少可选但推荐的资源文件: ${file.path} (${file.desc})`,
          `添加 ${file.desc} 到 resources 目录以用于应用打包`
        )
      } else {
        result.addError(
          `缺少必需的资源文件: ${file.path} (${file.desc})`,
          `创建 ${file.path} 文件`
        )
      }
    }
  }

  const existingResources = REQUIRED_RESOURCE_FILES.filter(f => fileExists(path.join(PROJECT_ROOT, f.path)))
  result.addPass(`资源文件检查: ${existingResources.length}/${REQUIRED_RESOURCE_FILES.length} 个文件存在`)

  return result
}

function checkSecurityAndProtocol() {
  const result = new CheckResult()

  const mainAppPath = path.join(PROJECT_ROOT, 'src', 'main', 'app', 'index.ts')
  if (!fileExists(mainAppPath)) {
    result.addError(
      '主进程入口文件不存在，无法检查安全配置',
      '创建 src/main/app/index.ts 文件'
    )
    return result
  }

  const content = fs.readFileSync(mainAppPath, 'utf-8')

  const securityChecks = [
    {
      name: '窗口打开处理器',
      pattern: /setWindowOpenHandler.*action:\s*['"]deny['"]/s,
      passMsg: '已正确配置窗口打开处理器，禁止弹出新窗口',
      errorMsg: '未配置安全的窗口打开处理器',
      fixAction: '在 app.on(\'web-contents-created\') 中添加 setWindowOpenHandler 并返回 { action: \'deny\' }'
    },
    {
      name: 'WebView 禁止',
      pattern: /will-attach-webview.*preventDefault/s,
      passMsg: '已正确禁止 webview 加载',
      errorMsg: '未禁止 webview 加载',
      fixAction: '在 app.on(\'web-contents-created\') 中监听 will-attach-webview 事件并调用 event.preventDefault()'
    },
    {
      name: '页面导航禁止',
      pattern: /will-navigate.*preventDefault/s,
      passMsg: '已正确禁止页面导航',
      errorMsg: '未禁止页面导航',
      fixAction: '在 app.on(\'web-contents-created\') 中监听 will-navigate 事件并调用 event.preventDefault()'
    }
  ]

  for (const check of securityChecks) {
    if (check.pattern.test(content)) {
      result.addPass(check.passMsg)
    } else {
      result.addError(check.errorMsg, check.fixAction)
    }
  }

  const securitySensitivePatterns = [
    { pattern: /nodeIntegration\s*:\s*true/, name: 'nodeIntegration 已启用' },
    { pattern: /contextIsolation\s*:\s*false/, name: 'contextIsolation 已禁用' },
    { pattern: /sandbox\s*:\s*false/, name: 'sandbox 已禁用' }
  ]

  const srcDir = path.join(PROJECT_ROOT, 'src')
  const allSourceFiles = []
  function scanDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        scanDir(fullPath)
      } else if (entry.isFile() && /\.(ts|js)$/.test(entry.name)) {
        allSourceFiles.push(fullPath)
      }
    }
  }
  scanDir(srcDir)

  let hasUnsafeConfig = false
  for (const file of allSourceFiles) {
    const fileContent = fs.readFileSync(file, 'utf-8')
    for (const { pattern, name } of securitySensitivePatterns) {
      if (pattern.test(fileContent)) {
        hasUnsafeConfig = true
        const relPath = path.relative(PROJECT_ROOT, file)
        result.addError(
          `检测到不安全的配置: ${name} (文件: ${relPath})`,
          '修改为安全配置：nodeIntegration: false, contextIsolation: true, sandbox: true'
        )
      }
    }
  }

  if (!hasUnsafeConfig) {
    result.addPass('所有源文件安全配置检查通过')
  }

  const protocolPattern = /protocol\.(register|registerBuffer|registerFile|registerStream)/
  if (protocolPattern.test(content)) {
    result.addPass('检测到自定义协议注册')
  }

  const schemePattern = /registerSchemesAsPrivileged/
  if (schemePattern.test(content)) {
    result.addPass('检测到协议权限配置')
  }

  return result
}

function checkBuildOutput() {
  const result = new CheckResult()
  const buildConfig = getBuildOutputConfig()

  if (!buildConfig) {
    result.addError(
      '无法确定构建输出目录，package.json 缺少 main 字段',
      '在 package.json 中添加 main 字段指向构建后的主进程入口'
    )
    return result
  }

  const { distPath, buildOutputDir, buildOutputPath, mainFileName, expectedArtifacts } = buildConfig

  result.addPass(`构建输出目录: ${buildOutputDir} (从 package.json main 字段解析)`)
  result.addPass(`主进程入口文件: ${mainFileName}`)

  if (!directoryExists(distPath)) {
    result.addError(
      `dist 目录不存在: ${path.relative(PROJECT_ROOT, distPath)}，表明项目尚未构建`,
      '运行构建命令生成构建产物',
      'npm run build'
    )
    return result
  }
  result.addPass(`dist 目录存在: ${path.relative(PROJECT_ROOT, distPath)}`)

  if (!directoryExists(buildOutputPath)) {
    result.addError(
      `Electron 构建输出目录不存在: ${buildOutputDir}`,
      '运行构建命令生成 Electron 构建产物',
      'npm run build'
    )
    return result
  }
  result.addPass(`Electron 构建输出目录存在: ${buildOutputDir}`)

  const buildFiles = fs.readdirSync(buildOutputPath)
  result.addPass(`构建目录包含 ${buildFiles.length} 个文件/目录`)

  for (const artifact of expectedArtifacts) {
    const fullPath = path.join(buildOutputPath, artifact.fileName)
    if (!fileExists(fullPath)) {
      result.addError(
        `缺少构建产物: ${buildOutputDir}/${artifact.fileName} (${artifact.desc})`,
        '重新运行构建命令以生成完整的构建产物',
        'npm run build'
      )
    } else {
      const stats = fs.statSync(fullPath)
      if (stats.size === 0) {
        result.addError(
          `构建产物为空: ${buildOutputDir}/${artifact.fileName}`,
          '重新运行构建命令',
          'npm run build'
        )
      } else {
        result.addPass(`${artifact.desc}存在: ${(stats.size / 1024).toFixed(2)} KB`)
      }
    }
  }

  const forbiddenPatterns = ['.map', '.d.ts']
  const foundForbidden = []
  function scanBuildDir(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true })
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        scanBuildDir(fullPath)
      } else if (forbiddenPatterns.some(p => entry.name.endsWith(p))) {
        foundForbidden.push(path.relative(PROJECT_ROOT, fullPath))
      }
    }
  }
  scanBuildDir(buildOutputPath)

  if (foundForbidden.length > 0) {
    result.addError(
      `构建产物中包含 ${foundForbidden.length} 个不应发布的调试文件 (${forbiddenPatterns.join(', ')})`,
      '在构建配置中排除这些调试文件',
      '检查构建配置中的 clean/cleanOptions 设置'
    )
  } else {
    result.addPass('构建产物中未检测到多余的调试文件')
  }

  const builtPkgPath = path.join(buildOutputPath, 'package.json')
  if (fileExists(builtPkgPath)) {
    const builtPkg = readJsonFile(builtPkgPath)
    if (builtPkg) {
      if (!builtPkg.main) {
        result.addError(
          '构建产物 package.json 缺少 main 入口字段',
          '检查构建配置，确保构建产物包含正确的 package.json'
        )
      } else {
        result.addPass(`构建产物入口配置正确: ${builtPkg.main}`)
      }
    }
  }

  return result
}

function parseArgs() {
  const args = process.argv.slice(2)
  let mode = 'all'
  for (const arg of args) {
    if (arg === '--prebuild' || arg === '--mode=prebuild') {
      mode = 'prebuild'
    } else if (arg === '--prepack' || arg === '--mode=prepack') {
      mode = 'prepack'
    } else if (arg === '--deps' || arg === '--after-install' || arg === '--mode=deps' || arg === '--mode=after-install') {
      mode = 'after-install'
    } else if (arg === '--all' || arg === '--mode=all') {
      mode = 'all'
    }
  }
  return mode
}

function getChecksByMode(mode) {
  const allChecks = {
    packageJson: { name: '📦 package.json 配置检查', fn: checkPackageJson },
    lockFile: { name: '🔒 依赖锁文件检查', fn: checkLockFile },
    lockFileAndDeps: { name: '🔒 依赖锁文件与 node_modules 检查', fn: checkLockFileAndDependencies },
    sourceFiles: { name: '📝 源代码文件完整性检查', fn: checkSourceFiles },
    electronPlatform: { name: '🖥️  Electron 平台配置检查', fn: checkElectronPlatformConfig },
    muyaAssets: { name: '🎨 Muya 核心模块检查', fn: checkMuyaAssets },
    staticResources: { name: '📚 静态资源完整性检查', fn: checkStaticResources },
    icons: { name: '🖼️  图标与资源文件检查', fn: checkIconsAndResources },
    security: { name: '🔐 安全配置与协议权限检查', fn: checkSecurityAndProtocol },
    buildOutput: { name: '📁 构建输出目录检查', fn: checkBuildOutput }
  }

  if (mode === 'prebuild') {
    return [
      allChecks.packageJson,
      allChecks.lockFile,
      allChecks.sourceFiles,
      allChecks.electronPlatform,
      allChecks.muyaAssets,
      allChecks.staticResources,
      allChecks.icons,
      allChecks.security
    ]
  } else if (mode === 'after-install') {
    return [
      allChecks.lockFileAndDeps
    ]
  } else if (mode === 'prepack') {
    return [
      allChecks.buildOutput
    ]
  }
  return Object.values(allChecks)
}

function getModeTitle(mode) {
  if (mode === 'prebuild') return '构建前检查 (prebuild)'
  if (mode === 'after-install') return '依赖完整性检查 (manual)'
  if (mode === 'prepack') return '打包前检查 (prepack)'
  return '完整发布前检查'
}

function runChecks(mode) {
  const title = getModeTitle(mode)
  console.log('')
  console.log(`🚀 MarkText ${title}`)
  console.log(`${'='.repeat(70)}`)
  console.log(`项目根目录: ${PROJECT_ROOT}`)
  console.log(`检查时间: ${new Date().toLocaleString()}`)
  console.log(`${'='.repeat(70)}`)

  const checks = getChecksByMode(mode)
  const finalResult = new CheckResult()

  for (const check of checks) {
    printSectionHeader(check.name)
    const result = check.fn()
    printResult(result)
    finalResult.merge(result)
  }

  printSectionHeader('📊 检查结果汇总')

  console.log(`  ✅ 通过: ${finalResult.passed.length} 项`)
  console.log(`  ❌ 错误: ${finalResult.errors.length} 项`)

  console.log('\n' + '='.repeat(70))

  if (finalResult.hasErrors()) {
    console.log(`\n❌ ${title}失败！必须修复以下所有错误后才能继续。\n`)
    console.log(`${'─'.repeat(70)}`)
    console.log('  需要修复的错误列表:')
    console.log(`${'─'.repeat(70)}`)
    for (let i = 0; i < finalResult.errors.length; i++) {
      const e = finalResult.errors[i]
      console.log(`\n  ${i + 1}. ${e.message}`)
      if (e.fixAction) {
        console.log(`     🔧 修复动作: ${e.fixAction}`)
      }
      if (e.fixCommand) {
        console.log(`     💻 执行命令: ${e.fixCommand}`)
      }
    }
    console.log(`\n${'─'.repeat(70)}`)
    console.log(`  共 ${finalResult.errors.length} 个错误需要修复`)
    console.log(`${'─'.repeat(70)}\n`)
    process.exit(1)
  } else {
    console.log(`\n✅ ${title}通过！`)
    console.log(`   共 ${finalResult.passed.length} 项检查全部通过。\n`)
    process.exit(0)
  }
}

try {
  const mode = parseArgs()
  runChecks(mode)
} catch (e) {
  console.error('\n❌ 检查过程中发生致命错误:')
  console.error(e.stack)
  console.log('')
  process.exit(1)
}
