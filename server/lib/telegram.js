// A short Telegram message to the app's owner, through a bot of theirs (https://core.telegram.org/bots/api#sendmessage).
// Free, and plain HTTPS, so it works on Render's free plan (which blocks mail ports) and on Supabase.
const ATTEMPTS = 3
const TIMEOUT_MS = 10_000
const LONGEST_WAIT_MS = 5_000
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Resolves to false without sending while the bot isn't set up. Telegram being busy or unreachable is tried again:
 * the same alert twice is better than none. A refusal (wrong token or chat) is not, and throws at once.
 */
export async function sendTelegram(text, { token, chatId, wait = pause }) {
  if (!token || !chatId) return false
  // The address holds the token, and Deno puts the address into its network errors: keep both out of the logs.
  const hide = (message) => String(message).replaceAll(token, '[token]')

  for (let attempt = 1; ; attempt++) {
    let problem
    let retryAfterMs = 1_000 * attempt
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
      const answer = await res.json().catch(() => null)
      if (res.ok && answer?.ok) return true
      problem = new Error(hide(`Telegram answered ${res.status}: ${answer?.description || 'no reason given'}`))
      if (res.status !== 429 && res.status < 500) throw Object.assign(problem, { final: true })
      if (answer?.parameters?.retry_after) retryAfterMs = answer.parameters.retry_after * 1_000
    } catch (error) {
      if (error.final) throw error
      problem = new Error(hide(`Telegram could not be reached: ${error.message}`))
    }
    if (attempt === ATTEMPTS) throw problem
    await wait(Math.min(retryAfterMs, LONGEST_WAIT_MS))
  }
}
