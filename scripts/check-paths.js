const fs = require('fs')
const path = require('path')

const ROOT = path.resolve(__dirname, '..')
const SRC = path.join(ROOT, 'src')
const DIST = path.join(ROOT, 'dist')
const RESOURCES = path.join(ROOT, 'resources')
const NODE_ENV = process.env.NODE_ENV || 'development'
const platform = process.platform

let passed = 0
let failed = 0
let warnings = 0
const fixes = new Set()

function check(label, checkFn) {
  try {
    const result = checkFn()
    if (result === true) {
      console.log(`  ✅ ${label}`)
      passed++
    } else if (result === 'warn') {
      console.log(`  ⚠️  ${label}`)
      warnings++
    } else if (typeof result === 'object' && result.fail) {
      console.log(`  ❌ ${label}`)
      if (result.reason) console.log(`       ${result.reason}`)
      if (result.fix) fixes.add(result.fix)
      failed++
    } else {
      console.log(`  ❌ ${label}`)
      failed++
    }
  } catch (err) {
    console.log(`  ❌ ${label} — ${err.message}`)
    failed++
  }
}

function isFile(p) {
  try { return fs.statSync(p).isFile() } catch { return false }
}
function isDir(p) {
  try { return fs.statSync(p).isDirectory() } catch { return false }
}
function fileNotEmpty(p) {
  try { return isFile(p) && fs.statSync(p).size > 0 } catch { return false }
}

console.log(`\n🔍 MarkText path validation (NODE_ENV=${NODE_ENV}, platform=${platform})\n`)

// --- Source tree ---
console.log('📦 Source tree')

check('src/muya/lib/ directory exists', () => {
  const p = path.join(SRC, 'muya', 'lib')
  if (!isDir(p)) return {
    fail: true,
    reason: `missing: ${p}`,
    fix: '确保 src/muya/lib 是 Muya 编辑器的核心资源，请检查 muya 子模块是否已初始化'
  }
  return true
})

check('src/muya/lib/index.js exists', () => {
  const p = path.join(SRC, 'muya', 'lib', 'index.js')
  if (!isFile(p)) return {
    fail: true,
    reason: `missing: ${p}`,
    fix: 'Muya 入口文件缺失，可能是 muya 子模块未正常 checkout'
  }
  return true
})

check('src/muya/lib/utils/index.js exists', () => {
  const p = path.join(SRC, 'muya', 'lib', 'utils', 'index.js')
  if (!isFile(p)) return {
    fail: true,
    reason: `missing: ${p}`,
    fix: 'Muya utils 缺失，影响 getImageInfo 等工具函数不可用'
  }
  return true
})

// --- Icons ---
console.log('\n🖼️  Icons')

check('resources/icons/ directory exists', () => {
  const p = path.join(RESOURCES, 'icons')
  if (!isDir(p)) return {
    fail: true,
    reason: `missing: ${p}`,
    fix: 'mkdir -p resources/icons 并放入各平台图标文件'
  }
  return true
})

check('resources/icons/icon.icns exists (macOS)', () => {
  const p = path.join(RESOURCES, 'icons', 'icon.icns')
  if (!isFile(p)) {
    const msg = `missing: ${p}`
    if (platform === 'darwin') return { fail: true, reason: msg, fix: '从设计稿导出 icon.icns 到 resources/icons/' }
    console.log(`       ${msg}`)
    return 'warn'
  }
  return true
})

check('resources/icons/icon.ico exists (Windows)', () => {
  const p = path.join(RESOURCES, 'icons', 'icon.ico')
  if (!isFile(p)) {
    const msg = `missing: ${p}`
    if (platform === 'win32') return { fail: true, reason: msg, fix: '从设计稿导出 icon.ico 到 resources/icons/' }
    console.log(`       ${msg}`)
    return 'warn'
  }
  return true
})

check('resources/icons/icon.png exists (Linux fallback)', () => {
  const p = path.join(RESOURCES, 'icons', 'icon.png')
  if (!isFile(p)) {
    const msg = `missing: ${p}`
    if (platform === 'linux') return { fail: true, reason: msg, fix: '从设计稿导出 icon.png 到 resources/icons/' }
    console.log(`       ${msg}`)
    return 'warn'
  }
  return true
})

// --- Build config alignment ---
console.log('\n⚙️  Build config alignment')

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
const build = pkg.build || {}

check('package.json "main" points to dist/electron/main.js', () => {
  if (pkg.main !== 'dist/electron/main.js') return {
    fail: true,
    reason: `current: ${pkg.main}`,
    fix: '"main" 字段应改为 "dist/electron/main.js"，与 paths.ts 的 getMainDistPath() 对齐'
  }
  return true
})

check('electron-builder files includes "dist/**/*"', () => {
  if (!build.files || !build.files.some(f => f === 'dist/**/*')) return {
    fail: true,
    reason: `missing pattern: ${JSON.stringify(build.files)}`,
    fix: '在 package.json 的 build.files 中加入 "dist/**/*"'
  }
  return true
})

check('electron-builder extraResources maps icons -> "icons"', () => {
  const extra = build.extraResources || []
  if (!extra.some(e => e.from && e.from.includes('icons') && e.to === 'icons')) return {
    fail: true,
    reason: `current: ${JSON.stringify(extra)}`,
    fix: '加入 { "from": "resources/icons", "to": "icons" } 到 build.extraResources，与 protocol.ts 的 getIconsPath() 一致'
  }
  return true
})

check('electron-builder extraResources maps muya/lib -> "muya"', () => {
  const extra = build.extraResources || []
  if (!extra.some(e => e.from && e.from.includes('muya/lib') && e.to === 'muya')) return {
    fail: true,
    reason: `current: ${JSON.stringify(extra)}`,
    fix: '加入 { "from": "src/muya/lib", "to": "muya" } 到 build.extraResources，与 protocol.ts 的 getMuyaDistPath() 一致'
  }
  return true
})

check('mac.icon references resources/icons/icon.icns', () => {
  if (!build.mac || !build.mac.icon || !build.mac.icon.includes('icon.icns')) return {
    fail: true,
    reason: `mac.icon: ${build.mac?.icon}`,
    fix: 'build.mac.icon 应设为 "resources/icons/icon.icns"'
  }
  return true
})

check('win.icon references resources/icons/icon.ico', () => {
  if (!build.win || !build.win.icon || !build.win.icon.includes('icon.ico')) return {
    fail: true,
    reason: `win.icon: ${build.win?.icon}`,
    fix: 'build.win.icon 应设为 "resources/icons/icon.ico"'
  }
  return true
})

// --- paths.ts alignment ---
console.log('\n📂 paths.ts resolution alignment')

const mainDistDev = path.join(DIST, 'electron')
const rendererDistDev = path.join(DIST, 'renderer')
const muyaDistDev = path.join(SRC, 'muya', 'lib')
const iconsDistDev = path.join(RESOURCES, 'icons')

check(`paths: mainDist (dev) -> ${path.relative(ROOT, mainDistDev)}`, () => {
  if (!isDir(DIST)) {
    console.log('       dist/ 未生成')
    return 'warn'
  }
  if (!isDir(mainDistDev)) return {
    fail: true,
    reason: `${mainDistDev} 不存在`,
    fix: '运行 npm run build:main 生成主进程产物'
  }
  return true
})

check(`paths: rendererDist (dev) -> ${path.relative(ROOT, rendererDistDev)}`, () => {
  if (!isDir(DIST)) {
    console.log('       dist/ 未生成')
    return 'warn'
  }
  if (!isDir(rendererDistDev)) return {
    fail: true,
    reason: `${rendererDistDev} 不存在`,
    fix: '运行 npm run build:renderer 生成渲染进程产物'
  }
  return true
})

check(`paths: muyaDist (dev) -> ${path.relative(ROOT, muyaDistDev)}`, () => {
  if (!isDir(muyaDistDev)) return {
    fail: true,
    reason: `${muyaDistDev} 不存在`,
    fix: '检查 Muya 子模块是否正确初始化'
  }
  return true
})

check(`paths: iconsDist (dev) -> ${path.relative(ROOT, iconsDistDev)}`, () => {
  if (!isDir(iconsDistDev)) return {
    fail: true,
    reason: `${iconsDistDev} 不存在`,
    fix: 'mkdir -p resources/icons 并放入各平台图标文件'
  }
  return true
})

// --- Build artifacts ---
console.log('\n🏗️  Build artifacts')

if (isDir(DIST)) {
  check('dist/electron/main.js exists and not empty', () => {
    const p = path.join(DIST, 'electron', 'main.js')
    if (!fileNotEmpty(p)) return {
      fail: true,
      reason: `${p} 不存在或为空`,
      fix: '运行 npm run build:main'
    }
    return true
  })

  check('dist/renderer/ directory exists', () => {
    const p = path.join(DIST, 'renderer')
    if (!isDir(p)) return {
      fail: true,
      reason: `${p} 不存在`,
      fix: '运行 npm run build:renderer'
    }
    return true
  })

  check('dist/renderer/index.html exists', () => {
    const p = path.join(DIST, 'renderer', 'index.html')
    if (!isFile(p)) return {
      fail: true,
      reason: `${p} 不存在`,
      fix: '运行 npm run build:renderer，确保 vite 输出到 dist/renderer/'
    }
    return true
  })

  check('dist/electron/preload.js exists', () => {
    const p = path.join(DIST, 'electron', 'preload.js')
    if (!isFile(p)) return {
      fail: true,
      reason: `${p} 不存在`,
      fix: '运行 npm run build:preload 生成 preload 脚本'
    }
    return true
  })
} else {
  console.log('  ⚠️  dist/ 未生成 — 先运行 npm run build')
  warnings++
}

// --- Protocol resource alignment ---
console.log('\n🔗 Protocol resource alignment')

check('mt-muya:// root (src/muya/lib) has parseable entries', () => {
  if (!isDir(muyaDistDev)) return {
    fail: true,
    reason: 'Muya 根目录不存在'
  }
  const entries = fs.readdirSync(muyaDistDev).length
  if (entries === 0) return {
    fail: true,
    reason: 'Muya 目录为空'
  }
  return true
})

check('mt-static:// can resolve renderer assets', () => {
  if (!isDir(rendererDistDev)) {
    console.log('       renderer 未构建')
    return 'warn'
  }
  return true
})

// --- env.ts alignment ---
console.log('\n🌡️  env.ts alignment')

check('MARKTEXT_VERSION fallback matches package.json version', () => {
  if (pkg.version !== '0.18.0') return {
    fail: true,
    reason: `package.json: ${pkg.version}`,
    fix: 'config.ts 的 MARKTEXT_VERSION fallback 应与 package.json 同步'
  }
  return true
})

check('NODE_ENV is set', () => {
  if (!NODE_ENV) return {
    fail: true,
    reason: 'NODE_ENV 未设置',
    fix: '运行时通过 cross-env NODE_ENV=development/production 设置'
  }
  return true
})

// --- Summary ---
console.log('\n' + '─'.repeat(60))
const total = passed + failed + warnings
console.log(`  Results: ${passed}/${total} passed, ${failed} failed, ${warnings} warnings`)

if (failed > 0) {
  console.log('\n  💡 修复建议:')
  Array.from(fixes).forEach((f, i) => console.log(`     ${i + 1}. ${f}`))
  console.log(`\n  🚨 请修复以上 ${failed} 项问题后再继续`)
  process.exit(1)
} else {
  console.log('\n  ✅ 所有路径校验通过')
  process.exit(0)
}
