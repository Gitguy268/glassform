// Bundles the test page of every framework package into e2e/pages/frameworks.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
const { compile } = createRequire(`${root}packages/svelte/`)('svelte/compiler')
const solid1 = `${root}packages/solid/node_modules/solid-js-1`
const svelte = {
  name: 'svelte',
  setup: ({ onLoad }) => onLoad({ filter: /\.svelte$/ }, ({ path }) => (
    { contents: compile(readFileSync(path, 'utf8'), { filename: path, generate: 'client' }).js.code }
  )),
}
const bundle = (name, entry = name, options = {}) => build({
  entryPoints: [`${root}packages/${entry}/tests/page.js`],
  outfile: `${root}e2e/pages/frameworks/${name}.js`,
  bundle: true,
  format: 'esm',
  target: 'es2022',
  logLevel: 'error',
  conditions: ['browser'],
  define: { 'process.env.NODE_ENV': '"production"', __VUE_OPTIONS_API__: 'true', __VUE_PROD_DEVTOOLS__: 'false', __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: 'false' },
  ...options,
})
await Promise.all([
  bundle('react'),
  bundle('vue'),
  bundle('svelte', 'svelte', { plugins: [svelte], conditions: ['svelte', 'browser'] }),
  bundle('solid'),
  bundle('solid1', 'solid', { alias: { '@solidjs/web': `${solid1}/web/dist/web.js`, 'solid-js': `${solid1}/dist/solid.js` } }),
  bundle('angular'),
  promisify(execFile)('pnpm', ['exec', 'tailwindcss', '-i', `${root}e2e/pages/classes.css`, '-o', `${root}e2e/pages/frameworks/tailwind.css`], { cwd: `${root}packages/tailwind` }),
])
