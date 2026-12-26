const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const supabase = require('@supabase/supabase-js')

const code = ts.transpileModule(fs.readFileSync('lib/realtime.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText

/** The app's live chat with Supabase's own library, on a stand-in connection. `joined` is what the server sends to. */
function app(t) {
  const joined = new Map()
  let socket = null
  class Connection {
    static CONNECTING = 0
    static OPEN = 1
    static CLOSING = 2
    static CLOSED = 3
    readyState = 0
    constructor() {
      socket = this
      setImmediate(() => { this.readyState = 1; this.onopen?.({}) })
    }
    send(text) {
      const [joinRef, ref, topic, event] = JSON.parse(text)
      if (event === 'phx_join') joined.set(topic, joinRef)
      if (event === 'phx_leave') joined.delete(topic)
      setImmediate(() => this.say([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]))
    }
    say(message) { this.onmessage?.({ data: JSON.stringify(message) }) }
    close() { this.readyState = 3; this.onclose?.({ code: 1000 }) }
  }
  let client = null
  const stubs = {
    '@supabase/supabase-js': { createClient: (url, key, options) => (client = supabase.createClient(url, key, { ...options, realtime: { transport: Connection } })) },
    'expo-constants': { __esModule: true, default: { expoConfig: { extra: { supabaseUrl: 'https://ref.supabase.co', supabaseAnonKey: 'public-key' } } } }
  }
  const exports = {}
  vm.runInNewContext(code, { exports, process: { env: {} }, require: (name) => stubs[name] })
  t.after(() => client?.realtime.disconnect())
  const settle = () => new Promise((resolve) => setTimeout(resolve, 30))
  return {
    subscribe: exports.subscribeChatChannel,
    settle,
    joined,
    /** The server's signal that something happened in this chat; it reaches only those who listen. */
    async signal(name, event) {
      const topic = `realtime:${name}`
      if (joined.has(topic)) socket.say([joined.get(topic), null, topic, 'broadcast', { type: 'broadcast', event, payload: {} }])
      await settle()
    }
  }
}

/** A chat screen: what it heard. */
function screen(phone, name) {
  const heard = []
  const close = phone.subscribe(name, { onMessage: () => heard.push('message'), onRead: () => heard.push('read') })
  return { heard, close }
}

test('the same chat open twice: closing one leaves the other live', async (t) => {
  const phone = app(t)
  const first = screen(phone, 'chat-a')
  await phone.settle()
  const second = screen(phone, 'chat-a')
  await phone.settle()
  await phone.signal('chat-a', 'message')
  assert.deepEqual([first.heard, second.heard], [['message'], ['message']])

  second.close()
  await phone.settle()
  await phone.signal('chat-a', 'message')
  await phone.signal('chat-a', 'read')
  assert.deepEqual(first.heard, ['message', 'message', 'read'], 'the chat underneath still hears new messages')
  assert.deepEqual(second.heard, ['message'], 'the closed one hears nothing more')
})

test('the last one to close leaves the chat, and opening it again is live again', async (t) => {
  const phone = app(t)
  const first = screen(phone, 'chat-a')
  const second = screen(phone, 'chat-a')
  const other = screen(phone, 'chat-b')
  await phone.settle()
  first.close()
  first.close()
  await phone.settle()
  assert.ok(phone.joined.has('realtime:chat-a'), 'closing one screen twice does not count for two')
  second.close()
  await phone.settle()
  assert.deepEqual([...phone.joined.keys()], ['realtime:chat-b'], 'nothing is left listening to a closed chat')

  const again = screen(phone, 'chat-a')
  await phone.settle()
  await phone.signal('chat-a', 'message')
  assert.deepEqual([again.heard, other.heard], [['message'], []])
})
