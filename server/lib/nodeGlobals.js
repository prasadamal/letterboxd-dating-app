// Node's global names, for the Supabase function (server/edge.js imports this first).
//
// Express and other packages use Buffer and setImmediate without importing them. Node has them everywhere;
// Supabase's runtime (it follows Deno 2.1) only gives them to packages it installs itself, not to a bundle like
// ours, and every request would hang on "Buffer is not defined". On Node nothing changes: each is already there.
import { Buffer } from 'node:buffer'
import process from 'node:process'
import { clearImmediate, setImmediate } from 'node:timers'

globalThis.global ??= globalThis
globalThis.process ??= process
globalThis.Buffer ??= Buffer
globalThis.setImmediate ??= setImmediate
globalThis.clearImmediate ??= clearImmediate
