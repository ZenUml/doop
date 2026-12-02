import process from 'node:process'
import { isMainThread } from 'node:worker_threads'

// Loaded only by the bundled desktop server. The shell owns the write end
// of this pipe. EOF also arrives if the shell crashes or is force-quit.
// Node runs --import modules in every worker thread too, where stdin is a
// stream that ends at once; sharp's WebAssembly build starts such workers,
// so only the main thread may treat EOF as the shell asking to stop.
if (isMainThread) {
  process.stdin.once('end', () => process.kill(process.pid, 'SIGTERM'))
  process.stdin.resume()
}
