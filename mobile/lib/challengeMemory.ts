// The result of a friend's challenge, kept on this device so reopening the link shows it again (web only;
// in the phone app the screen simply starts fresh). Private browsing just doesn't remember it.
const key = (code: string) => `twotickets_challenge_${code}`

function read<T>(code: string): T | null {
  try {
    const raw = globalThis.localStorage?.getItem(key(code))
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

function write(code: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key(code), JSON.stringify(value))
  } catch {
    // Not remembered; nothing else changes.
  }
}

const challengeMemory = { read, write }
export default challengeMemory
