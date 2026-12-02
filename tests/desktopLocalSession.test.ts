import { expect, it } from 'vitest'
import { startServer } from './harness'

/* Apple 5.1.1(v): the Mac app may not make people register before they can use
   features that need no account. The desktop server signs this machine in
   itself, as the library's owner, so the app opens straight onto its library. */

async function sessionUser(base: string, cookie: string) {
  const res = await fetch(`${base}/api/auth/get-session`, { headers: { cookie } })
  return (await res.json()) as { user?: { id: string; email: string } } | null
}

function cookieFrom(res: Response): string {
  return res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ')
}

it('the desktop server opens a session for this machine without a sign-in form', async () => {
  const server = await startServer({ DIAGRAMLY_DESKTOP_STARTUP_TOKEN: 'launch-one' })
  try {
    const res = await fetch(`${server.base}/api/desktop/local-session`, { method: 'POST' })
    expect(res.status).toBe(200)
    const cookie = cookieFrom(res)
    expect(cookie).not.toBe('')
    const first = await sessionUser(server.base, cookie)
    expect(first?.user?.id).toBeTruthy()
    /* a second launch signs in as the same person, not a new account */
    const again = await fetch(`${server.base}/api/desktop/local-session`, { method: 'POST' })
    const second = await sessionUser(server.base, cookieFrom(again))
    expect(second?.user?.id).toBe(first?.user?.id)
  } finally {
    server.stop()
    await server.stopped
  }
}, 30_000)

it('refuses a tunnel or a cross-site page, and a hosted server has no such route', async () => {
  const desktop = await startServer({ DIAGRAMLY_DESKTOP_STARTUP_TOKEN: 'launch-two' })
  try {
    const tunnel = await fetch(`${desktop.base}/api/desktop/local-session`, {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.9' },
    })
    expect(tunnel.status).toBe(404)
    expect(tunnel.headers.getSetCookie()).toEqual([])
    const page = await fetch(`${desktop.base}/api/desktop/local-session`, {
      method: 'POST',
      headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' },
    })
    expect(page.status).toBe(404)
  } finally {
    desktop.stop()
    await desktop.stopped
  }
  const hosted = await startServer({ DIAGRAMLY_DESKTOP_STARTUP_TOKEN: '' })
  try {
    const res = await fetch(`${hosted.base}/api/desktop/local-session`, { method: 'POST' })
    expect(res.status).toBe(404)
    expect(res.headers.getSetCookie()).toEqual([])
  } finally {
    hosted.stop()
    await hosted.stopped
  }
}, 60_000)
