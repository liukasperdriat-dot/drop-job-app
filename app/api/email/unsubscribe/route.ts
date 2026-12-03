import { NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { isValidUnsubscribe } from '@/lib/email/unsubscribe'

// Désinscription des relances par e-mail.
// - POST depuis la page /desinscription (formulaire) → retour sur la page.
// - POST « un clic » envoyé par la messagerie (RFC 8058, en-tête List-Unsubscribe).
// - GET : simple redirection vers la page de confirmation, pour qu'un logiciel
//   qui ouvre les liens d'un e-mail (antivirus, aperçu) ne désinscrive personne.

export const dynamic = 'force-dynamic'

async function readParams(request: Request): Promise<{ u: string | null; t: string | null; fromPage: boolean }> {
  const url = new URL(request.url)
  let u = url.searchParams.get('u')
  let t = url.searchParams.get('t')
  let fromPage = false
  const type = request.headers.get('content-type') ?? ''
  if (type.includes('application/x-www-form-urlencoded') || type.includes('multipart/form-data')) {
    const form = await request.formData().catch(() => null)
    if (form) {
      u = (form.get('u') as string | null) ?? u
      t = (form.get('t') as string | null) ?? t
      fromPage = form.get('source') === 'page'
    }
  }
  return { u, t, fromPage }
}

export async function POST(request: Request) {
  const { u, t, fromPage } = await readParams(request)
  const back = (status: string) => NextResponse.redirect(new URL(`/desinscription?${new URLSearchParams({ status })}`, request.url), 303)

  if (!isValidUnsubscribe(u, t)) {
    return fromPage ? back('invalide') : NextResponse.json({ error: 'Lien invalide' }, { status: 400 })
  }

  const { error } = await createAdminClient()
    .from('profiles')
    .upsert({ id: u, email_reminders_opt_out_at: new Date().toISOString() }, { onConflict: 'id' })
  if (error) {
    console.error('[désinscription] enregistrement impossible :', error.code, error.message)
    return fromPage ? back('erreur') : NextResponse.json({ error: 'Réessayez plus tard' }, { status: 500 })
  }
  return fromPage ? back('ok') : NextResponse.json({ unsubscribed: true })
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const target = new URL('/desinscription', request.url)
  for (const key of ['u', 't']) {
    const value = url.searchParams.get(key)
    if (value) target.searchParams.set(key, value)
  }
  return NextResponse.redirect(target, 303)
}
