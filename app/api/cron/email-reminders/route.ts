import { NextResponse } from 'next/server'
import { timingSafeEqual } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { findCandidates, type Candidate } from '@/lib/email/reminder-candidates'
import { canSendEmails, sendReminder } from '@/lib/email/reminders'

// Relances automatiques par e-mail, lancées une fois par jour par Vercel Cron
// (voir vercel.json). Vercel envoie « Authorization: Bearer <CRON_SECRET> » :
// sans cette variable, la route refuse tout appel.
//
// Anti-doublon : chaque relance est d'abord réservée dans email_reminders
// (unique par compte et par étape), puis envoyée. Une relance réservée n'est
// jamais renvoyée, même si l'envoi a échoué (statut « failed »).
//
// ?dry=1 : compte les destinataires par étape sans rien envoyer ni réserver.

export const dynamic = 'force-dynamic'
export const maxDuration = 60

const MAX_PER_RUN = 50
const PAUSE_MS = 600 // limite de débit de Resend

const missingTable = (code?: string) => code === '42P01' || code === 'PGRST205' || code === '42703'

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET
  if (!secret) return false
  const given = Buffer.from(request.headers.get('authorization') ?? '')
  const expected = Buffer.from(`Bearer ${secret}`)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET) {
    console.error('[relances] CRON_SECRET manquante : route désactivée')
    return NextResponse.json({ error: 'Non configuré' }, { status: 503 })
  }
  if (!authorized(request)) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 })

  const dryRun = new URL(request.url).searchParams.get('dry') === '1'
  if (!dryRun && !canSendEmails()) {
    console.error('[relances] RESEND_API_KEY manquante : aucun envoi')
    return NextResponse.json({ error: 'E-mail non configuré' }, { status: 503 })
  }

  const admin = createAdminClient()

  let candidates: Candidate[]
  try {
    candidates = await findCandidates(admin)
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    console.error('[relances] sélection impossible :', message)
    const setup = /does not exist|schema cache|email_reminders_opt_out_at/i.test(message)
    return NextResponse.json(
      { error: setup ? 'Exécuter supabase/email-reminders.sql' : 'Sélection impossible' },
      { status: setup ? 503 : 500 },
    )
  }

  const byKind = (list: Candidate[]) =>
    list.reduce<Record<string, number>>((acc, c) => ({ ...acc, [c.kind]: (acc[c.kind] ?? 0) + 1 }), {})

  if (dryRun) return NextResponse.json({ dryRun: true, candidates: byKind(candidates) })

  const batch = candidates.slice(0, MAX_PER_RUN)
  const result = { sent: 0, failed: 0, skipped: 0, deferred: candidates.length - batch.length }

  for (const candidate of batch) {
    const outcome = await remind(admin, candidate)
    result[outcome]++
    if (outcome !== 'skipped') await new Promise(r => setTimeout(r, PAUSE_MS))
  }

  console.info('[relances]', JSON.stringify({ ...result, byKind: byKind(batch) }))
  return NextResponse.json(result)
}

async function remind(admin: ReturnType<typeof createAdminClient>, { userId, kind }: Candidate): Promise<'sent' | 'failed' | 'skipped'> {
  // 1. Réservation : échoue si cette relance existe déjà (index unique)
  const { error: claimError } = await admin.from('email_reminders').insert({ user_id: userId, kind })
  if (claimError) {
    if (claimError.code !== '23505' && !missingTable(claimError.code)) {
      console.error('[relances] réservation impossible :', kind, claimError.code, claimError.message)
    }
    return 'skipped'
  }

  // 2. Adresse et prénom du compte
  const { data: auth, error: authError } = await admin.auth.admin.getUserById(userId)
  const email = auth?.user?.email
  if (authError || !email) {
    await admin.from('email_reminders').update({ status: 'failed', error: 'adresse introuvable' }).eq('user_id', userId).eq('kind', kind)
    return 'failed'
  }
  const { data: profile } = await admin.from('user_profiles').select('full_name').eq('user_id', userId).maybeSingle()
  const meta = auth.user.user_metadata ?? {}
  const fullName: string = (typeof profile?.full_name === 'string' && profile.full_name) || meta.full_name || meta.name || ''
  const firstName = fullName.trim().split(/\s+/)[0] ?? ''

  // 3. Envoi
  try {
    const providerId = await sendReminder(kind, email, userId, firstName)
    await admin.from('email_reminders')
      .update({ status: 'sent', provider_id: providerId, sent_at: new Date().toISOString() })
      .eq('user_id', userId).eq('kind', kind)
    return 'sent'
  } catch (err) {
    const message = (err instanceof Error ? err.message : String(err)).slice(0, 300)
    console.error('[relances] envoi refusé :', kind, message)
    await admin.from('email_reminders').update({ status: 'failed', error: message }).eq('user_id', userId).eq('kind', kind)
    return 'failed'
  }
}
