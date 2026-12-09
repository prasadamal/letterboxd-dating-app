import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// The 22bd0b6 deploy failed because the web build imported docs/legal and the
// image never copied it. Every file the web app imports from outside src/ must
// be copied by the Dockerfile's web stage and not dropped by .dockerignore.

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const read = (path) => readFileSync(join(root, path), 'utf8')
const posix = (path) => path.split(sep).join('/')

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(jsx?|mjs|tsx?)$/.test(name) ? [path] : []
  })
}

function importsOutsideSrc() {
  const found = new Set()
  for (const file of sourceFiles(join(root, 'src'))) {
    const text = readFileSync(file, 'utf8')
    for (const [, spec] of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
      const target = posix(relative(root, resolve(dirname(file), spec.split('?')[0])))
      if (!target.startsWith('src/')) found.add(target)
    }
  }
  return [...found].sort()
}

function webStageCopies() {
  const web = read('Dockerfile').split(/^FROM /m).find((stage) => /AS web\b/.test(stage))
  assert.ok(web, 'Dockerfile has a web build stage')
  return [...web.matchAll(/^COPY\s+(?!--from)(.+)$/gm)]
    .flatMap(([, args]) => args.trim().split(/\s+/).slice(0, -1))
}

function ignoredByDocker(path) {
  let ignored = false
  for (const raw of read('.dockerignore').split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const negate = line.startsWith('!')
    const pattern = negate ? line.slice(1) : line
    if (path === pattern || path.startsWith(`${pattern}/`)) ignored = !negate
  }
  return ignored
}

test('the web app imports something from outside src (so this check has teeth)', () => {
  assert.ok(importsOutsideSrc().includes('docs/legal/PRIVACY_POLICY.md'))
})

test('every file the web app imports from outside src reaches the Docker web build', () => {
  const copies = webStageCopies()
  for (const path of importsOutsideSrc()) {
    assert.ok(
      copies.some((source) => path === source || path.startsWith(`${source.replace(/\/$/, '')}/`)),
      `${path} is imported by src but the Dockerfile web stage does not COPY it`
    )
    assert.equal(ignoredByDocker(path), false, `${path} is imported by src but .dockerignore drops it`)
  }
})
