// Bundles the API (server/edge.js) into supabase/functions/api/server.js, the code of the Supabase Edge Function.
//
// One file, built from node_modules, so the function runs the same package versions as Render (package-lock.json)
// and Supabase has nothing to download. Run before `supabase functions deploy api`; see docs/supabase-function.md.
import { build } from 'esbuild'
import { builtinModules } from 'node:module'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const outfile = path.join(root, 'supabase/functions/api/server.js')

// Supabase rejects a function bigger than this after its own bundling; stay well under it.
const MAX_BYTES = 10 * 1024 * 1024

// Packages the function doesn't need, replaced by empty ones: settings come from the function's secrets, not a
// .env file, and the Swagger pages (off in production) read their files from disk.
const stubs = {
  'dotenv/config': 'export {}',
  'swagger-ui-express': 'const off = () => (_req, _res, next) => next(); export default { serve: [], setup: off }'
}

const stubPlugin = {
  name: 'stubs',
  setup(builder) {
    const filter = new RegExp(`^(${Object.keys(stubs).map((name) => name.replace(/[/.-]/g, '\\$&')).join('|')})$`)
    builder.onResolve({ filter }, (args) => ({ path: args.path, namespace: 'stub' }))
    builder.onLoad({ filter: /.*/, namespace: 'stub' }, (args) => ({ contents: stubs[args.path], loader: 'js' }))
  }
}

// Supabase's bundler only takes Node's own modules by their node: name ("node:url", not "url"); packages use both.
const nodeBuiltins = new Set(builtinModules.filter((name) => !name.startsWith('_')))
const nodePrefixPlugin = {
  name: 'node-prefix',
  setup(builder) {
    // Both spellings: left to esbuild, even "node:net" comes out as "net".
    builder.onResolve({ filter: /^(node:)?[a-z_][a-z0-9_/]*$/ }, ({ path: name }) => {
      if (name.startsWith('node:')) return { path: name, external: true }
      return nodeBuiltins.has(name) ? { path: `node:${name}`, external: true } : undefined
    })
  }
}

export async function buildFunction({ minify = true, write = true, to = outfile } = {}) {
  const result = await build({
    entryPoints: [path.join(root, 'server/edge.js')],
    outfile: to,
    write,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'es2022',
    minifyWhitespace: minify,
    minifySyntax: minify,
    // Names stay, so errors in the function's logs still say which function failed.
    keepNames: true,
    legalComments: 'none',
    define: { 'process.env.NODE_ENV': '"production"' },
    // Packages written for Node's require() load Node's own modules through it.
    banner: { js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);" },
    plugins: [stubPlugin, nodePrefixPlugin],
    logLevel: 'warning'
  })
  if (write) {
    const { size } = await stat(to)
    if (size > MAX_BYTES) throw new Error(`The function is ${size} bytes, more than ${MAX_BYTES}`)
    return { outfile: to, size, result }
  }
  return { result }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { size } = await buildFunction()
  console.log(`Built ${path.relative(root, outfile)} (${(size / 1024 / 1024).toFixed(1)} MB)`)
}
