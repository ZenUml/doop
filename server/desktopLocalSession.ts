import { createHmac } from 'node:crypto'
import { asc } from 'drizzle-orm'
import { auth } from './auth.ts'
import { db } from './db/index.ts'
import * as authSchema from './db/auth-schema.ts'

/* The Mac app has no account of its own to ask for: its library lives on this
   machine, and Apple (guideline 5.1.1(v)) does not let an app make people
   register before they reach features that need no account. So the desktop
   server signs this machine in itself, as the library's owner — the same
   earliest account /mcp already acts as — and creates that owner on first
   launch. The caller must already have passed isLocalDesktopRequest. */
const LOCAL_OWNER = { name: 'Diagramly', email: 'local@diagramly.app' }

/** better-auth's signed cookie value: the token, a dot, and its HMAC-SHA256 in base64, URL-encoded */
function signedCookieValue(token: string, secret: string): string {
  const signature = createHmac('sha256', secret).update(token).digest('base64')
  return encodeURIComponent(`${token}.${signature}`)
}

function serialize(name: string, value: string, a: Record<string, unknown>): string {
  const parts = [`${name}=${value}`, `Path=${a.path ?? '/'}`]
  if (typeof a.maxAge === 'number') parts.push(`Max-Age=${a.maxAge}`)
  if (a.httpOnly) parts.push('HttpOnly')
  if (a.secure) parts.push('Secure')
  if (typeof a.sameSite === 'string')
    parts.push(`SameSite=${a.sameSite[0]!.toUpperCase()}${a.sameSite.slice(1).toLowerCase()}`)
  return parts.join('; ')
}

/** A fresh session for the library's owner, as the Set-Cookie header that carries it. */
export async function openLocalSession(): Promise<string> {
  const ctx = await auth.$context
  const [owner] = await db
    .select({ id: authSchema.user.id })
    .from(authSchema.user)
    .orderBy(asc(authSchema.user.createdAt))
    .limit(1)
  const userId = owner?.id ?? (await ctx.internalAdapter.createUser({ ...LOCAL_OWNER, emailVerified: true })).id
  const session = await ctx.internalAdapter.createSession(userId)
  const cookie = ctx.authCookies.sessionToken
  return serialize(
    cookie.name,
    signedCookieValue(session.token, ctx.secret),
    cookie.attributes as Record<string, unknown>,
  )
}
