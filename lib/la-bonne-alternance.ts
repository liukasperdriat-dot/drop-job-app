import { NIVEAUX } from '@/lib/niveaux'

// ── La Bonne Alternance (API publique de l'État) ─────────────────────────────
//
// Offres en apprentissage et en contrat de professionnalisation.
// Documentation : https://api.apprentissage.beta.gouv.fr/fr/documentation-technique
//
// - Clé obligatoire (compte gratuit sur api.apprentissage.beta.gouv.fr), envoyée
//   en « Authorization: Bearer ». Sans LBA_API_KEY, la source est simplement
//   ignorée : France Travail et Adzuna fonctionnent comme avant.
// - 60 appels par minute au maximum : un seul essai, court, par recherche, et
//   une pause de la source après une panne (jamais de rafale de nouvelles tentatives).
// - Pas de recherche par mots-clés : on cherche par codes ROME (métiers France
//   Travail) autour d'un point GPS (ville) ou par département.
// - Les offres France Travail que l'API relaie sont exclues : elles viennent déjà
//   de France Travail directement (pas de doublon, pas de place perdue).

const LBA_SEARCH_URL = 'https://api.apprentissage.beta.gouv.fr/api/job/v1/search'
const LBA_TIMEOUT_MS = 4000
const LBA_PAUSE_AFTER_FAILURE_MS = 60_000
const LBA_MAX_CALLS_PER_MINUTE = 50 // marge sous la limite de 60

export const LBA_SOURCE = 'La Bonne Alternance'

export class LbaUnavailableError extends Error {
  constructor(message: string, readonly reason: 'non-configuree' | 'pause' | 'panne') {
    super(message)
    this.name = 'LbaUnavailableError'
  }
}

export function isLbaConfigured(): boolean {
  return !!process.env.LBA_API_KEY
}

// ── Codes ROME des mots-clés ────────────────────────────────────────────────
// Métiers du catalogue (pages /offres/[métier]/[ville]) : codes ROME les plus
// fréquents dans les offres France Travail correspondantes (relevé du 04/12/2026,
// 150 offres par métier). Les autres mots-clés passent par romesFromFtResults.

const sansAccents = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const normalizeKeyword = (s: string) => sansAccents(s).replace(/[^a-z0-9]+/g, ' ').trim()

const ROMES_CATALOGUE: Record<string, string[]> = {
  'vendeur': ['D1106', 'D1212', 'D1214', 'D1211'],
  'preparateur de commandes': ['N1103'],
  'developpeur web': ['M1855'],
  'infirmier': ['J1506', 'J1502'],
  'commercial': ['D1407', 'D1410', 'D1401', 'D1403'],
  'comptable': ['M1203', 'M1213'],
  'serveur': ['G1803'],
  'aide soignant': ['J1501'],
  'cuisinier': ['G1609', 'G1606', 'G1601'],
  'agent d entretien': ['K2204', 'K2205', 'I1203'],
  'chauffeur livreur': ['N4105', 'N4101'],
  'assistant administratif': ['M1607'],
  'caissier': ['D1505', 'D1507'],
  'cariste': ['N1101'],
  'electricien': ['F1602', 'I1309', 'F1605'],
  'auxiliaire de vie': ['K1311', 'K1306'],
  'agent de securite': ['K2503'],
  'conseiller clientele': ['D1403', 'C1102'],
  'marketing': ['M1705', 'M1718'],
  'manutentionnaire': ['N1105', 'N1101'],
}

// Recherches génériques : toutes les offres en alternance du secteur géographique
const MOTS_GENERIQUES = new Set(['', 'alternance', 'apprentissage', 'apprenti', 'apprentie', 'contrat pro', 'contrat de professionnalisation', 'professionnalisation'])

/**
 * Codes ROME d'un mot-clé :
 * - tableau : codes à interroger ;
 * - null    : recherche générique, sans filtre métier ;
 * - undefined : mot-clé inconnu, à déduire des offres France Travail.
 */
export function romesForKeyword(keyword: string): string[] | null | undefined {
  const k = normalizeKeyword(keyword)
    .replace(/\b(en )?(alternance|apprentissage)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (MOTS_GENERIQUES.has(normalizeKeyword(keyword)) || !k) return null
  return ROMES_CATALOGUE[k]
}

/** Codes ROME dominants (≥ 15 % des offres, 3 au plus) d'une recherche France Travail. */
export function romesFromFtResults(results: Array<{ romeCode?: unknown }>): string[] {
  const counts = new Map<string, number>()
  for (const r of results) {
    if (typeof r.romeCode === 'string' && /^[A-N]\d{4}$/.test(r.romeCode)) {
      counts.set(r.romeCode, (counts.get(r.romeCode) ?? 0) + 1)
    }
  }
  if (results.length < 3) return []
  return [...counts.entries()]
    .filter(([, n]) => n / results.length >= 0.15)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([code]) => code)
}

// ── Mise au format commun ───────────────────────────────────────────────────

// Département d'un code postal (Corse : 2A / 2B, outre-mer : 3 chiffres)
export function departementFromPostalCode(cp: string): string {
  if (cp.startsWith('20')) return Number(cp) < 20200 ? '2A' : '2B'
  if (cp.startsWith('97') || cp.startsWith('98')) return cp.slice(0, 3)
  return cp.slice(0, 2)
}

// « 20 AVENUE DE SEGUR 75007 PARIS » → « 75 - PARIS » (même forme que France
// Travail : le filtre par département et la déduplication s'appliquent tels quels)
export function formatLbaLocation(address: string): string {
  const m = address.match(/\b(\d{5})\s+([^\d,]+?)\s*(?:CEDEX.*)?$/i)
  if (!m) return address.trim()
  return `${departementFromPostalCode(m[1])} - ${m[2].trim().toUpperCase()}`
}

const WORD_START = new RegExp('(^|[^\\p{L}\\p{N}])(\\p{L})', 'gu')
// Les intitulés saisis tout en majuscules sont remis en forme, les autres gardés tels quels
function tidyTitle(title: string): string {
  const t = title.trim().replace(/\s+/g, ' ')
  if (t !== t.toUpperCase()) return t
  return t.toLowerCase().replace(WORD_START, (_, sep: string, c: string) => sep + c.toUpperCase())
}

// Niveau européen du diplôme préparé (3 = CAP … 7 = Bac+5) → échelle de lib/niveaux.ts
const RANG_EUROPEEN: Record<string, number> = { '3': 1, '4': 2, '5': 3, '6': 4, '7': 5 }

const TELETRAVAIL: Record<string, string> = { remote: 'Télétravail total', hybrid: 'Télétravail partiel' }

const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [])
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')

function contractLabel(types: string[]): string {
  const apprentissage = types.includes('Apprentissage')
  const pro = types.includes('Professionnalisation')
  if (apprentissage && !pro) return 'Alternance (apprentissage)'
  if (pro && !apprentissage) return 'Alternance (contrat de professionnalisation)'
  return 'Alternance'
}

function frenchDate(iso: string): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' })
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function mapLbaJob(j: any) {
  const offer = j?.offer ?? {}
  const workplace = j?.workplace ?? {}
  const contract = j?.contract ?? {}
  const id = text(j?.identifier?.id) || text(j?.identifier?.partner_job_id)
  const title = tidyTitle(text(offer.title))
  if (!id || !title) return null

  const rank = RANG_EUROPEEN[text(offer.target_diploma?.european)] ?? null
  const types = list(contract.type)

  // Description complète pour l'aperçu et pour la génération du CV et de la lettre
  const sections: string[] = []
  if (text(offer.description)) sections.push(text(offer.description))
  if (text(workplace.description)) sections.push(`L’entreprise : ${text(workplace.description)}`)
  const skills = list(offer.desired_skills)
  if (skills.length) sections.push(`Compétences attendues :\n- ${skills.join('\n- ')}`)
  const toLearn = list(offer.to_be_acquired_skills)
  if (toLearn.length) sections.push(`Compétences qui seront acquises :\n- ${toLearn.join('\n- ')}`)
  const access = list(offer.access_conditions)
  if (access.length) sections.push(`Conditions d’accès :\n- ${access.join('\n- ')}`)
  const details = [
    `Contrat : ${contractLabel(types).toLowerCase()}`,
    text(offer.target_diploma?.label) && `Diplôme préparé : ${text(offer.target_diploma.label)}`,
    typeof contract.duration === 'number' && contract.duration > 0 && `Durée : ${contract.duration} mois`,
    text(contract.start) && frenchDate(text(contract.start)) && `Début : ${frenchDate(text(contract.start))}`,
  ].filter(Boolean)
  sections.push(details.join('\n'))

  return {
    id: `lba-${id}`,
    title,
    company: text(workplace.brand) || text(workplace.name) || text(workplace.legal_name) || 'Entreprise non précisée',
    location: formatLbaLocation(text(workplace.location?.address)),
    contract: contractLabel(types),
    salary: 'Salaire NC',
    salaryMin: null,
    salaryMax: null,
    // Filtre « jusqu'à mon niveau » : on entre en alternance avec le niveau
    // inférieur au diplôme préparé (un BTS se prépare après le Bac)
    diplomaRank: rank === null ? null : Math.max(0, rank - 1),
    diploma: rank === null ? null : `${NIVEAUX[rank]} en alternance`,
    // Contrat de formation : aucune expérience préalable n'est exigée
    debutant: true,
    description: sections.join('\n\n'),
    url: text(j?.apply?.url),
    publishedAt: text(offer.publication?.creation) || null,
    source: LBA_SOURCE,
    remote: TELETRAVAIL[text(contract.remote)] ?? '',
  }
}

export type LbaJob = NonNullable<ReturnType<typeof mapLbaJob>>

// ── Appel de l'API ──────────────────────────────────────────────────────────

let pausedUntil = 0
const recentCalls: number[] = []

export type LbaSearch = {
  romes: string[] | null           // null : tous les métiers
  latitude?: number | null
  longitude?: number | null
  radiusKm?: number | null
  departement?: string | null
  limit: number
}

export async function fetchLbaJobs(o: LbaSearch): Promise<LbaJob[]> {
  const key = process.env.LBA_API_KEY
  if (!key) throw new LbaUnavailableError('LBA_API_KEY absente', 'non-configuree')
  const now = Date.now()
  if (now < pausedUntil) throw new LbaUnavailableError('source en pause après une panne', 'pause')
  while (recentCalls.length && now - recentCalls[0] > 60_000) recentCalls.shift()
  if (recentCalls.length >= LBA_MAX_CALLS_PER_MINUTE) throw new LbaUnavailableError('limite de 60 appels par minute', 'pause')
  recentCalls.push(now)

  const params = new URLSearchParams()
  if (o.romes?.length) params.append('romes', o.romes.join(','))
  if (o.latitude != null && o.longitude != null) {
    params.append('latitude', String(o.latitude))
    params.append('longitude', String(o.longitude))
    params.append('radius', String(Math.min(200, Math.max(1, Math.round(o.radiusKm || 30)))))
  } else if (o.departement) {
    params.append('departements', o.departement)
  }
  params.append('partners_to_exclude', 'France Travail')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), LBA_TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(`${LBA_SEARCH_URL}?${params}`, {
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
      cache: 'no-store',
      signal: controller.signal,
    })
  } catch (err) {
    pausedUntil = Date.now() + LBA_PAUSE_AFTER_FAILURE_MS
    const e = err as Error
    throw new LbaUnavailableError(e.name === 'AbortError' ? `délai dépassé (${LBA_TIMEOUT_MS / 1000} s)` : e.message, 'panne')
  } finally {
    clearTimeout(timeout)
  }
  console.log('[LBA] status:', res.status, params.toString())
  if (!res.ok) {
    // Clé refusée, limite atteinte ou panne : la source est mise en pause une minute
    if (res.status === 401 || res.status === 403 || res.status === 429 || res.status >= 500) {
      pausedUntil = Date.now() + LBA_PAUSE_AFTER_FAILURE_MS
    }
    const body = (await res.text().catch(() => '')).slice(0, 200)
    throw new LbaUnavailableError(`HTTP ${res.status} ${body}`, 'panne')
  }
  let data: { jobs?: unknown[]; warnings?: Array<{ message?: string }> }
  try {
    data = await res.json()
  } catch {
    throw new LbaUnavailableError('réponse illisible', 'panne')
  }
  if (data.warnings?.length) console.warn('[LBA] avertissements:', data.warnings.map(w => w.message).join(' | ').slice(0, 300))
  const jobs = (data.jobs || [])
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((j: any) => !j?.offer?.status || j.offer.status === 'Active')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .filter((j: any) => j?.identifier?.partner_label !== 'France Travail')
    .map(mapLbaJob)
    .filter((j): j is LbaJob => j !== null)
    .slice(0, o.limit)
  console.log('[LBA] jobs returned:', jobs.length)
  return jobs
}
