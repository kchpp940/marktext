#!/usr/bin/env node

const fs = require('fs')
const path = require('path')

const PROJECT_ROOT = path.resolve(__dirname, '..')
const MANIFEST_PATH = path.join(PROJECT_ROOT, 'src', 'common', 'styleManifest.json')
const MUYA_REGISTRY_PATH = path.join(PROJECT_ROOT, 'src', 'muya', 'lib', 'utils', 'styleRegistry.js')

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

function resolveNodeModulePath(importPath) {
  const possiblePaths = [
    path.join(PROJECT_ROOT, 'node_modules', importPath),
    path.join(PROJECT_ROOT, 'src', 'muya', 'node_modules', importPath),
    path.join(PROJECT_ROOT, '..', importPath),
    path.join(PROJECT_ROOT, '..', 'node_modules', importPath)
  ]
  for (const p of possiblePaths) {
    if (fs.existsSync(p)) return p
  }
  return null
}

function arraysEqual(a, b) {
  return JSON.stringify([...a].sort()) === JSON.stringify([...b].sort())
}

function checkStyleResources() {
  const errors = []

  console.log('🔍 Checking style resources...\n')

  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf-8'))
  console.log(`📋 Manifest version: ${manifest.version}`)
  console.log(`📋 Required styles in manifest: ${Object.keys(manifest.requiredStyles).length}\n`)

  const muyaRegistryContent = fs.readFileSync(MUYA_REGISTRY_PATH, 'utf-8')
  const muyaStyles = parseMuyaStyleNames(muyaRegistryContent)

  const manifestRequired = Object.keys(manifest.requiredStyles)
  const muyaRequired = muyaStyles.required || []

  if (!arraysEqual(manifestRequired, muyaRequired)) {
    errors.push(
      `Mismatch between manifest.requiredStyles and MUYA_REQUIRED_STYLES:\n` +
      `  Manifest: [${manifestRequired.join(', ')}]\n` +
      `  Muya:     [${muyaRequired.join(', ')}]`
    )
  } else {
    console.log('✅ Manifest ↔ Muya required styles match')
  }

  const manifestPreview = manifest.previewStyles || []
  const muyaPreview = muyaStyles.preview || []
  if (!arraysEqual(manifestPreview, muyaPreview)) {
    errors.push(
      `Mismatch between manifest.previewStyles and MUYA_PREVIEW_STYLES:\n` +
      `  Manifest: [${manifestPreview.join(', ')}]\n` +
      `  Muya:     [${muyaPreview.join(', ')}]`
    )
  } else {
    console.log('✅ Manifest ↔ Muya preview styles match')
  }

  const manifestExport = manifest.exportStyles || []
  const muyaExport = muyaStyles.export || []
  if (!arraysEqual(manifestExport, muyaExport)) {
    errors.push(
      `Mismatch between manifest.exportStyles and MUYA_EXPORT_STYLES:\n` +
      `  Manifest: [${manifestExport.join(', ')}]\n` +
      `  Muya:     [${muyaExport.join(', ')}]`
    )
  } else {
    console.log('✅ Manifest ↔ Muya export styles match')
  }

  console.log('\n📦 Checking CSS files exist...')
  for (const [name, config] of Object.entries(manifest.requiredStyles)) {
    const resolved = resolveNodeModulePath(config.path)
    if (!resolved) {
      errors.push(`Missing required style: ${name} (path: ${config.path})`)
    } else {
      console.log(`  ✅ ${name}: ${config.path}`)
    }
  }

  console.log('\n🖋 Checking font files exist...')
  for (const [fontFamily, fontConfig] of Object.entries(manifest.fonts || {})) {
    const basePath = fontConfig.basePath
    let missingFonts = 0
    for (const fontFile of fontConfig.files || []) {
      const fullPath = path.join(basePath, fontFile)
      const resolved = resolveNodeModulePath(fullPath)
      if (!resolved) {
        missingFonts++
      }
    }
    if (missingFonts === 0) {
      console.log(`  ✅ ${fontFamily}: ${fontConfig.files.length} fonts`)
    } else {
      errors.push(`Missing fonts: ${fontFamily} - ${missingFonts}/${fontConfig.files.length} font files not found`)
      console.log(`  ❌ ${fontFamily}: ${missingFonts}/${fontConfig.files.length} missing`)
    }
  }

  console.log('\n🎭 Checking Mermaid themes...')
  const mermaidThemes = Object.keys(manifest.mermaidThemes || {})
  if (mermaidThemes.length > 0) {
    console.log(`  ✅ ${mermaidThemes.length} themes defined: ${mermaidThemes.join(', ')}`)
  } else {
    errors.push('No Mermaid themes defined in manifest')
  }

  console.log('\n')
  if (errors.length > 0) {
    console.error('❌ Style resource check FAILED!')
    console.error('❌ Errors:')
    for (const e of errors) {
      console.error(`  - ${e}`)
    }
    console.log('')
    process.exit(1)
  }

  console.log('✅ All style resource checks passed!')
  process.exit(0)
}

try {
  checkStyleResources()
} catch (e) {
  console.error('❌ Fatal error during style resource check:')
  console.error(e.stack)
  process.exit(1)
}
