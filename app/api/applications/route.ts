import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  const body = await request.json().catch(() => ({}))
  const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
  const job_title = text(body?.job_title, 200)
  // Annonce externe sans entreprise : libellé neutre (la colonne est obligatoire)
  const company = text(body?.company, 200) || (body?.source === 'externe' ? 'Offre externe' : '')
  // Offre agrégée : son identifiant. Offre externe : identifiant synthétique
  // « externe:… » calculé à partir de l'annonce (ou aucun) : jamais d'erreur.
  const job_id = text(body?.job_id, 120) || null
  const location = text(body?.location, 200) || null
  const contract = text(body?.contract, 100) || null
  const salary = text(body?.salary, 100) || null

  if (!job_title || !company) {
    return NextResponse.json({ error: 'job_title et company sont requis' }, { status: 400 })
  }

  if (job_id) {
    const { data: existing } = await supabase
      .from('applications')
      .select('id')
      .eq('user_id', user.id)
      .eq('job_id', job_id)
      .maybeSingle()
    if (existing) return NextResponse.json({ duplicate: true, id: existing.id })
  }

  const { data, error } = await supabase
    .from('applications')
    .insert({ user_id: user.id, job_id, job_title, company, location, contract, salary })
    .select('id')
    .single()

  if (error) {
    console.error('[applications] insert error:', error.code, error.message)
    return NextResponse.json({ error: 'Une erreur est survenue. Réessayez dans un instant.' }, { status: 500 })
  }

  return NextResponse.json({ id: data.id })
}

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 })
  }

  const { data, error } = await supabase
    .from('applications')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[applications] select error:', error.code, error.message)
    return NextResponse.json({ error: 'Une erreur est survenue. Réessayez dans un instant.' }, { status: 500 })
  }

  return NextResponse.json({ applications: data })
}
