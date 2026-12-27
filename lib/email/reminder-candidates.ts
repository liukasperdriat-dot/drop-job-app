import type { createAdminClient } from '@/lib/supabase/admin'
import { isProfileComplete } from '@/lib/analytics/server'
import type { ReminderKind } from './reminders'

// Sélection des destinataires des relances, à partir de conversion_events,
// profiles, user_profiles et email_reminders.
//
// Règles communes : jamais un compte Premium ou ayant payé, jamais un compte
// désinscrit, jamais deux fois la même étape (email_reminders), au plus
// MAX_PER_ACCOUNT relances par compte (engagement de la politique de confidentialité).
//
// Fenêtres : la relance J+N part entre N et N+2 jours après l'événement. Une
// exécution du cron manquée est rattrapée le lendemain ; au-delà, on n'écrit
// plus (une relance très tardive n'a plus de sens).

type Admin = ReturnType<typeof createAdminClient>

export type Candidate = { userId: string; kind: ReminderKind }

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const MAX_PER_ACCOUNT = 3

type EventRow = { user_id: string | null; event: string; created_at: string; metadata: Record<string, unknown> | null }

function iso(ms: number) {
  return new Date(ms).toISOString()
}

async function events(admin: Admin, event: string, from: number, to: number): Promise<EventRow[]> {
  const { data, error } = await admin
    .from('conversion_events')
    .select('user_id, event, created_at, metadata')
    .eq('event', event)
    .gte('created_at', iso(from))
    .lt('created_at', iso(to))
    .not('user_id', 'is', null)
    .order('created_at', { ascending: true })
    .limit(1000)
  if (error) throw new Error(`conversion_events : ${error.message}`)
  return (data ?? []) as EventRow[]
}

async function usersWithEvents(admin: Admin, userIds: string[], names: string[]): Promise<Set<string>> {
  if (!userIds.length) return new Set()
  const { data, error } = await admin
    .from('conversion_events')
    .select('user_id')
    .in('user_id', userIds)
    .in('event', names)
  if (error) throw new Error(`conversion_events : ${error.message}`)
  return new Set((data ?? []).map(r => r.user_id as string))
}

export async function findCandidates(admin: Admin, now = Date.now()): Promise<Candidate[]> {
  const candidates: Candidate[] = []

  // ── Paiement abandonné : page de paiement ouverte il y a 1 à 3 jours, sans abonnement ──
  const checkouts = await events(admin, 'checkout_opened', now - 3 * DAY, now - DAY)
  const checkoutIds = [...new Set(checkouts.map(e => e.user_id as string))]
  const subscribed = await usersWithEvents(admin, checkoutIds, ['subscription_paid'])
  const abandoned = new Set(checkoutIds.filter(id => !subscribed.has(id)))
  for (const userId of abandoned) candidates.push({ userId, kind: 'checkout_abandoned_d1' })

  // ── Profil incomplet : inscrit il y a 1 à 3 jours, ni profil complété, ni CV, ni paiement ouvert ──
  const signups = await events(admin, 'signup', now - 3 * DAY, now - DAY)
  const signupIds = [...new Set(signups.map(e => e.user_id as string))]
  const progressed = await usersWithEvents(admin, signupIds, ['profile_completed', 'cv_generated', 'checkout_opened', 'subscription_paid'])
  let incomplete = signupIds.filter(id => !progressed.has(id))
  if (incomplete.length) {
    // Double vérification sur le profil enregistré
    const { data, error } = await admin
      .from('user_profiles')
      .select('user_id, full_name, title, experiences')
      .in('user_id', incomplete)
    if (error) throw new Error(`user_profiles : ${error.message}`)
    const complete = new Set((data ?? []).filter(p => isProfileComplete(p)).map(p => p.user_id as string))
    incomplete = incomplete.filter(id => !complete.has(id))
  }
  for (const userId of incomplete) candidates.push({ userId, kind: 'profile_incomplete_d1' })

  // ── Passage Premium : CV gratuit généré il y a 1 à 3 jours (J+1) ou 3 à 5 jours (J+3) ──
  const cvs = (await events(admin, 'cv_generated', now - 5 * DAY, now - DAY))
    .filter(e => e.metadata?.premium !== true)
  const firstCv = new Map<string, number>()
  for (const e of cvs) {
    const id = e.user_id as string
    if (!firstCv.has(id)) firstCv.set(id, new Date(e.created_at).getTime())
  }
  const paid = await usersWithEvents(admin, [...firstCv.keys()], ['subscription_paid'])
  for (const [userId, at] of firstCv) {
    // Une seule relance à la fois : le paiement abandonné passe avant
    if (paid.has(userId) || abandoned.has(userId)) continue
    const age = now - at
    if (age >= DAY && age < 3 * DAY) candidates.push({ userId, kind: 'premium_d1' })
    else if (age >= 3 * DAY && age < 5 * DAY) candidates.push({ userId, kind: 'premium_d3' })
  }

  if (!candidates.length) return []
  const ids = [...new Set(candidates.map(c => c.userId))]

  // ── Exclusions : Premium, désinscrits, relance déjà envoyée ──
  const { data: profiles, error: profilesError } = await admin
    .from('profiles')
    .select('id, is_premium, email_reminders_opt_out_at')
    .in('id', ids)
  if (profilesError) throw new Error(`profiles : ${profilesError.message}`)
  const excluded = new Set(
    (profiles ?? []).filter(p => p.is_premium || p.email_reminders_opt_out_at).map(p => p.id as string),
  )

  const { data: sent, error: sentError } = await admin
    .from('email_reminders')
    .select('user_id, kind')
    .in('user_id', ids)
  if (sentError) throw new Error(`email_reminders : ${sentError.message}`)
  const already = new Set((sent ?? []).map(r => `${r.user_id}:${r.kind}`))

  const sentCount = new Map<string, number>()
  for (const r of sent ?? []) sentCount.set(r.user_id as string, (sentCount.get(r.user_id as string) ?? 0) + 1)

  return candidates.filter(c => !excluded.has(c.userId) && (sentCount.get(c.userId) ?? 0) < MAX_PER_ACCOUNT && !already.has(`${c.userId}:${c.kind}`))
}
