// Déduplication des offres entre sources (France Travail, La Bonne Alternance, Adzuna).
//
// Une même annonce est souvent relayée par plusieurs agrégateurs, avec des
// différences de forme : « VENDEUR H/F » / « Vendeur (F/H) », « Lyon 03 » /
// « 69 - LYON » / « Lyon, Rhône », « Decathlon SAS » / « DECATHLON ». La clé
// normalisée combine intitulé + entreprise + ville ; la première occurrence,
// dans l'ordre de priorité des sources, est gardée.

const strip = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim()

// Mots qui ne distinguent pas deux annonces : genre, type de contrat, liaisons
const TITLE_NOISE = new Set([
  'h', 'f', 'x', 'hf', 'fh', 'hfx', 'fhx',
  'alternance', 'alternant', 'alternante', 'apprentissage', 'apprenti', 'apprentie', 'contrat', 'professionnalisation', 'pro',
  'cdi', 'cdd', 'interim', 'en', 'de', 'du', 'des', 'd', 'la', 'le', 'les', 'l', 'a', 'et', 'un', 'une',
])

// Formes juridiques en fin ou en début de raison sociale
const COMPANY_NOISE = new Set(['sas', 'sasu', 'sarl', 'eurl', 'sa', 'sca', 'snc', 'sci', 'scop', 'selarl', 'ste', 'societe', 'et', 'cie', 'france'])

const NO_COMPANY = new Set(['', 'entreprise non precisee', 'offre externe', 'confidentiel', 'confidentielle', 'entreprise confidentielle'])

export function titleKey(title: string): string {
  return strip(title).split(' ').filter(w => w && !TITLE_NOISE.has(w)).join(' ')
}

export function companyKey(company: string): string {
  const c = strip(company)
  if (NO_COMPANY.has(c)) return ''
  return c.split(' ').filter(w => w && !COMPANY_NOISE.has(w)).join(' ')
}

// « 69 - LYON 03 » → « lyon » ; « Lyon, Rhône » → « lyon » ; « Paris 7e Arrondissement » → « paris »
export function cityKey(location: string): string {
  let l = location.trim()
  const ft = l.match(/^\s*(?:\d{2,3}|2A|2B)\s+-\s+(.+)$/i)
  if (ft) l = ft[1]
  l = l.split(',')[0]
  return strip(l)
    .split(' ')
    .filter(w => w && !/^\d+(er|e|eme)?$/.test(w) && w !== 'cedex' && w !== 'arrondissement')
    .join(' ')
}

/** Clé de doublon d'une offre, ou null si l'offre ne peut pas être comparée sans risque. */
export function dedupKey(job: { title?: unknown; company?: unknown; location?: unknown }): string | null {
  const t = titleKey(String(job.title ?? ''))
  const c = companyKey(String(job.company ?? ''))
  const v = cityKey(String(job.location ?? ''))
  // Sans entreprise ni ville, deux « Vendeur » différents seraient confondus
  if (!t || !c || !v) return null
  return `${t}|${c}|${v}`
}

/**
 * Retire les doublons de plusieurs listes d'offres, rangées par ordre de priorité
 * (la première liste gagne). Les doublons internes à une source sont aussi retirés.
 * Renvoie les listes filtrées, dans le même ordre, et le nombre d'offres écartées.
 */
export function dedupeAcrossSources<T extends { title?: unknown; company?: unknown; location?: unknown }>(
  lists: T[][],
): { lists: T[][]; removed: number } {
  const seen = new Set<string>()
  let removed = 0
  const out = lists.map(list =>
    list.filter(job => {
      const key = dedupKey(job)
      if (key === null) return true
      if (seen.has(key)) {
        removed++
        return false
      }
      seen.add(key)
      return true
    }),
  )
  return { lists: out, removed }
}

/**
 * Répartit les places entre les sources : chaque source reçoit d'abord son quota,
 * puis les places laissées libres (source vide, en panne ou écartée) sont données
 * aux autres, dans l'ordre des listes, jusqu'au total.
 */
export function allocateBySource<T>(lists: T[][], quotas: number[], total: number): T[][] {
  const taken = lists.map((l, i) => Math.min(l.length, quotas[i] ?? 0))
  let left = total - taken.reduce((a, b) => a + b, 0)
  for (let i = 0; i < lists.length && left > 0; i++) {
    const extra = Math.min(left, lists[i].length - taken[i])
    taken[i] += extra
    left -= extra
  }
  return lists.map((l, i) => l.slice(0, taken[i]))
}
