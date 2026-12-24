// Asks Claude to run the full check (node scripts/check.mjs) before it finishes, if this session changed code.
// Wired up in .claude/settings.json. It only compares fingerprints, so it takes well under a second.
//
//   start          SessionStart hook: remembers what the code looked like
//   stop           Stop hook: sends Claude back, once per version of the code, if the check hasn't passed on it
//   fingerprint    prints the fingerprint of the code as it is now
//   running <fp>   scripts/check.mjs is checking this code (its process id is kept, so a wait isn't interrupted)
//   passed <fp>    scripts/check.mjs passed on this code
//
// Notes are kept inside .git, so they are never committed. Files that no check reads (CODE below) don't count.
// Cloud sessions with more than one repository don't run repository hooks; AGENTS.md asks for the check there.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..')
// Tests and the state index read the documents in docs/legal and docs/state-machines, so those count.
const CODE = ['--', '.', ':(exclude,glob)*.md', ':(exclude,glob)mobile/*.md', ':!docs/production', ':!.claude']

const git = (args, input) => execFileSync('git', args, { cwd: ROOT, input, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] })
const notes = join(git(['rev-parse', '--absolute-git-dir']).trim(), 'full-check')
const read = (name) => { try { return readFileSync(join(notes, name), 'utf8').trim() } catch { return '' } }
const write = (name, text) => { mkdirSync(notes, { recursive: true }); writeFileSync(join(notes, name), text + '\n') }

function fingerprint() {
  const files = [...new Set(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard', ...CODE]).split('\0'))]
    .filter((f) => f && existsSync(join(ROOT, f)) && lstatSync(join(ROOT, f)).isFile()).sort()
  const hashes = git(['hash-object', '--no-filters', '--stdin-paths'], files.join('\n') + '\n')
  return createHash('sha256').update(files.join('\n') + '\n' + hashes).digest('hex').slice(0, 16)
}
// True when the code is the same as what is already on the main branch, for example right after a merge.
function sameAsMain() {
  try {
    git(['diff', '--quiet', 'origin/main', ...CODE])
    return !git(['ls-files', '--others', '--exclude-standard', ...CODE]).trim()
  } catch { return false }
}
function checkIsRunning(fp) {
  const [pid, checking] = read('running').split(' ')
  if (!pid || checking !== fp) return false
  try { process.kill(Number(pid), 0); return true } catch { return false }
}
const input = () => { try { return JSON.parse(readFileSync(0, 'utf8')) } catch { return {} } }

const [mode, value] = process.argv.slice(2)
if (mode === 'fingerprint') console.log(fingerprint())
else if (mode === 'running') write('running', `${process.ppid} ${value}`)
else if (mode === 'passed') write('passed', [value, ...read('passed').split('\n')].filter(Boolean).slice(0, 20).join('\n'))
else if (mode === 'start' || mode === 'stop') {
  try {
    const { session_id: id = 'session', source } = input()
    const begin = `start-${String(id).replace(/[^\w-]/g, '')}`
    const now = fingerprint()
    if (mode === 'start') {
      // Resuming or compacting carries on the same work, so the first note stays.
      if (!read(begin) || source === 'startup' || source === 'clear') write(begin, now)
    } else if (read(begin) && now !== read(begin) && !read('passed').split('\n').includes(now) && !checkIsRunning(now) && !sameAsMain()) {
      // Only once per version of the code, so a check that can't pass here never traps the session.
      if (read('reminded') !== now) {
        write('reminded', now)
        console.error('The code changed in this session and the full check has not passed on it. Run `node scripts/check.mjs` ' +
          '(allow it 5 minutes), fix what fails, and run it again until it passes. If it cannot pass here, or you only ' +
          'switched branches, tell the user exactly what was not checked and why, then finish.')
        process.exitCode = 2
      }
    }
  } catch (e) { console.error(`full-check hook: ${e.message}`) } // a broken hook must not block the session
} else { console.error('Usage: full-check.mjs start|stop|fingerprint|running <fp>|passed <fp>'); process.exitCode = 1 }
