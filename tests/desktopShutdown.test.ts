import { spawn } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { expect, it } from 'vitest'

/* The Mac app starts its server with `node --import server/desktopShutdown.mjs`
   and holds the server's stdin open; closing it asks the server to shut down.
   Node also runs --import modules inside every worker thread, where stdin ends
   at once. sharp's WebAssembly build starts worker threads on its first image,
   so the hook killed the whole server a few seconds after launch (build 53). */

const hook = pathToFileURL(fileURLToPath(new URL('../server/desktopShutdown.mjs', import.meta.url))).href

const program = `
import { Worker } from 'node:worker_threads'
process.on('SIGTERM', () => process.stdout.write('SIGTERM\\n', () => process.exit(0)))
setInterval(() => {}, 1000) // the real server's listening socket keeps it alive
console.log('ready')
new Worker('setTimeout(() => {}, 200)', { eval: true })
`

function run(closeStdinAfterMs: number | null) {
  const child = spawn(process.execPath, ['--import', hook, '--input-type=module', '-e', program], {
    stdio: ['pipe', 'pipe', 'inherit'],
  })
  let output = ''
  child.stdout.on('data', (chunk) => (output += chunk))
  if (closeStdinAfterMs !== null) setTimeout(() => child.stdin.end(), closeStdinAfterMs)
  return { child, output: () => output }
}

it('keeps the desktop server running when a worker thread starts', async () => {
  const { child, output } = run(null)
  await new Promise((resolve) => setTimeout(resolve, 1500))
  const alive = child.exitCode === null && child.signalCode === null
  child.kill('SIGKILL')
  expect(output()).not.toContain('SIGTERM')
  expect(alive).toBe(true)
}, 10_000)

it('still shuts the desktop server down when the shell closes its stdin', async () => {
  const { child, output } = run(500)
  const code = await new Promise((resolve) => child.on('exit', resolve))
  expect(output()).toContain('SIGTERM')
  expect(code).toBe(0)
}, 10_000)
