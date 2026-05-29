#!/usr/bin/env node

const fs = require('fs')
const path = require('path')

const PROJECT_ROOT = path.resolve(__dirname, '..')
const SRC_DIR = path.join(PROJECT_ROOT, 'src')

const FORBIDDEN_ALIASES = [
  { pattern: /from\s+['"]@common\//g, alias: '@common/' },
  { pattern: /import\s+['"]@common\//g, alias: '@common/' },
  { pattern: /from\s+['"]@muya\//g, alias: '@muya/' },
  { pattern: /import\s+['"]@muya\//g, alias: '@muya/' },
]

const INCLUDE_EXTENSIONS = new Set(['.ts', '.js', '.vue'])
const EXCLUDE_PATHS = ['node_modules/', 'dist/', 'src/muya/lib/']

function walkDir(dir, callback) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    const relativePath = path.relative(PROJECT_ROOT, fullPath).replace(/\\/g, '/')

    if (EXCLUDE_PATHS.some(p => relativePath.startsWith(p) || relativePath.includes('/' + p))) {
      continue
    }

    if (entry.isDirectory()) {
      walkDir(fullPath, callback)
    } else if (entry.isFile()) {
      const ext = path.extname(entry.name)
      if (INCLUDE_EXTENSIONS.has(ext)) {
        callback(fullPath, relativePath)
      }
    }
  }
}

function checkForbiddenAliases() {
  console.log('🔍 Checking for non-resolvable path aliases...\n')

  const errors = []
  let scannedFiles = 0

  walkDir(SRC_DIR, (filePath, relativePath) => {
    scannedFiles++
    const content = fs.readFileSync(filePath, 'utf-8')
    const lines = content.split('\n')

    for (const rule of FORBIDDEN_ALIASES) {
      const regex = new RegExp(rule.pattern.source, rule.pattern.flags)
      for (let i = 0; i < lines.length; i++) {
        let match
        while ((match = regex.exec(lines[i])) !== null) {
          errors.push({
            file: relativePath,
            line: i + 1,
            column: match.index + 1,
            alias: rule.alias,
            snippet: match[0].trim()
          })
        }
      }
    }
  })

  console.log(`📁 Scanned ${scannedFiles} source files`)

  if (errors.length === 0) {
    console.log('\n✅ No non-resolvable aliases found.')
    console.log('   (This branch has no build config — @common/ and @muya/ cannot be resolved at runtime.)')
    process.exit(0)
  } else {
    console.error(`\n❌ Found ${errors.length} non-resolvable alias(es):\n`)
    for (const e of errors) {
      console.error(`  ❌ ${e.file}:${e.line}:${e.column}`)
      console.error(`     The '${e.alias}' alias is not configured in any build tool.`)
      console.error(`     This branch has no Vite/Webpack/Rollup config — the alias cannot be resolved at runtime.`)
      console.error(`     Found: "${e.snippet}"`)
      console.error('')
    }
    process.exit(1)
  }
}

try {
  checkForbiddenAliases()
} catch (e) {
  console.error('❌ Fatal error during alias check:')
  console.error(e.stack)
  process.exit(1)
}
