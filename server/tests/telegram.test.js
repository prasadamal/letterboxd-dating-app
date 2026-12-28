import test from 'node:test'
import assert from 'node:assert/strict'
import { sendTelegram } from '../lib/telegram.js'

const bot = { token: '123456:TEST-token-not-real', chatId: '42' }
const reply = (status, body) => () => new Response(JSON.stringify(body), { status })

/** Answers each call with the next of `answers`, and notes the calls and the waits between them. */
async function withTelegram(answers, run) {
  const original = globalThis.fetch
  const calls = []
  const waits = []
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), body: JSON.parse(init.body) })
    return answers[calls.length - 1]()
  }
  try {
    await run({ calls, waits, wait: async (ms) => { waits.push(ms) } })
  } finally {
    globalThis.fetch = original
  }
}

test('nothing is sent until both the token and the chat are set', () =>
  withTelegram([], async ({ calls }) => {
    assert.equal(await sendTelegram('hello', { token: bot.token }), false)
    assert.equal(await sendTelegram('hello', { chatId: bot.chatId }), false)
    assert.equal(calls.length, 0)
  }))

test('the message goes to the owner\'s chat as plain text', () =>
  withTelegram([reply(200, { ok: true, result: {} })], async ({ calls }) => {
    assert.equal(await sendTelegram('hello', bot), true)
    assert.equal(calls[0].url, `https://api.telegram.org/bot${bot.token}/sendMessage`)
    assert.deepEqual(calls[0].body, { chat_id: '42', text: 'hello', link_preview_options: { is_disabled: true } })
  }))

test('busy or unreachable is tried again, waiting as long as Telegram asks but never long', () =>
  withTelegram([
    reply(429, { ok: false, parameters: { retry_after: 3 } }),
    reply(429, { ok: false, parameters: { retry_after: 600 } }),
    reply(200, { ok: true })
  ], async ({ calls, waits, wait }) => {
    assert.equal(await sendTelegram('hello', { ...bot, wait }), true)
    assert.equal(calls.length, 3)
    assert.deepEqual(waits, [3000, 5000])
  }))

test('it gives up after three tries, and the error never shows the token', () => {
  const down = () => { throw new Error(`error sending request for url (https://api.telegram.org/bot${bot.token}/sendMessage)`) }
  return withTelegram([down, down, down], async ({ calls, wait }) => {
    await assert.rejects(sendTelegram('hello', { ...bot, wait }), (error) => /could not be reached/.test(error.message) && !error.message.includes(bot.token))
    assert.equal(calls.length, 3)
  })
})

test('a wrong token or chat is not tried again', () =>
  withTelegram([reply(400, { ok: false, description: 'Bad Request: chat not found' })], async ({ calls, wait }) => {
    await assert.rejects(sendTelegram('hello', { ...bot, wait }), /400: Bad Request: chat not found/)
    assert.equal(calls.length, 1)
  }))
