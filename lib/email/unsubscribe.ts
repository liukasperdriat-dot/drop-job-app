import { createHmac, timingSafeEqual } from 'crypto'

// Lien de désinscription des relances : signé (HMAC), sans compte à ouvrir.
// Clé : EMAIL_LINK_SECRET si elle existe, sinon dérivée de la clé service_role
// (jamais exposée au navigateur ; le HMAC ne la révèle pas).

const SITE = (process.env.NEXT_PUBLIC_APP_URL || 'https://www.drop-job.fr').replace(/\/$/, '')

function key(): string | null {
  const base = process.env.EMAIL_LINK_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY
  return base ? createHmac('sha256', 'drop-job:unsubscribe').update(base).digest('hex') : null
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function unsubscribeToken(userId: string): string {
  const k = key()
  if (!k) throw new Error('clé de signature absente')
  return createHmac('sha256', k).update(`unsubscribe:${userId}`).digest('base64url')
}

export function isValidUnsubscribe(userId: unknown, token: unknown): userId is string {
  if (typeof userId !== 'string' || typeof token !== 'string' || !UUID.test(userId)) return false
  let expected: Buffer
  try { expected = Buffer.from(unsubscribeToken(userId)) } catch { return false }
  const given = Buffer.from(token)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

/** Page de désinscription (avec bouton de confirmation) */
export function unsubscribePageUrl(userId: string): string {
  return `${SITE}/desinscription?${new URLSearchParams({ u: userId, t: unsubscribeToken(userId) })}`
}

/** Désinscription en un clic (en-tête List-Unsubscribe, RFC 8058) */
export function unsubscribeOneClickUrl(userId: string): string {
  return `${SITE}/api/email/unsubscribe?${new URLSearchParams({ u: userId, t: unsubscribeToken(userId) })}`
}

export function siteUrl(path: string): string {
  return `${SITE}${path}`
}
