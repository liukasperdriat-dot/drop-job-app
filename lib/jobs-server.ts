import { cache } from 'react'
import { unstable_cache } from 'next/cache'
import { GET as searchJobsRoute } from '@/app/api/jobs/route'
import { getApplyUrl } from '@/lib/apply-url'

// Offres d'une page SEO « métier × ville », rendues côté serveur.
// La recherche réutilise exactement la logique de /api/jobs (France Travail,
// La Bonne Alternance et Adzuna, sans doublons), appelée directement sans requête HTTP, et le résultat est mis en
// cache 24 h (pages régénérées en arrière-plan), ou 6 h s'il manque une source.

export type PageJob = {
  id: string
  title: string
  company: string
  location: string
  contract: string
  salary: string
  salaryMin: number | null   // brut annuel, en euros
  salaryMax: number | null
  source: string
  description: string
  applyUrl: string
  debutant: boolean
  diploma: string
}

type RawJob = Record<string, unknown>

const str = (v: unknown) => (typeof v === 'string' ? v : v == null ? '' : String(v))
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

function toPageJob(j: RawJob): PageJob {
  return {
    id: str(j.id),
    title: str(j.title),
    company: str(j.company),
    location: str(j.location),
    contract: str(j.contract),
    salary: str(j.salary),
    // Montant horaire ou mensuel converti : affiché, mais hors du salaire médian « brut/an »
    salaryMin: j.salaryConverted ? null : num(j.salaryMin),
    salaryMax: j.salaryConverted ? null : num(j.salaryMax),
    source: str(j.source),
    // Description raccourcie : suffisante pour l'aperçu et la génération du CV
    description: str(j.description).slice(0, 4000),
    applyUrl: getApplyUrl({ source: str(j.source), id: str(j.id), url: str(j.url), redirect_url: str(j.redirect_url) }),
    debutant: j.debutant === true,
    diploma: str(j.diploma),
  }
}

async function loadJobs(keyword: string, location: string): Promise<{ jobs: PageJob[]; partial: boolean }> {
  const params = new URLSearchParams({ keyword, location, source: 'tout' })
  const res = await searchJobsRoute(new Request(`http://localhost/api/jobs?${params}`))
  const data = (await res.json()) as { jobs?: RawJob[]; error?: string; warning?: string }
  const jobs = (data.jobs || []).map(toPageJob).filter(j => j.title)
  // Aucune offre à cause d'une panne : on lève une erreur pour ne pas mettre
  // ce résultat vide en cache (la page affiche alors un lien vers la recherche)
  if (jobs.length === 0 && data.error) throw new Error(data.error)
  // Avertissement = une source principale (France Travail, Adzuna) n'a pas répondu
  return { jobs, partial: !!data.warning }
}

class PartialResultError extends Error {}

// Résultat complet : gardé 24 h. Résultat incomplet : une erreur empêche sa mise en
// cache, et Next.js garde la dernière liste complète s'il en a une.
const cachedCompleteJobs = unstable_cache(async (keyword: string, location: string) => {
  const { jobs, partial } = await loadJobs(keyword, location)
  if (partial) throw new PartialResultError('une source ne répond pas')
  return jobs
}, ['offres-metier-ville-v5'], { revalidate: 86400 })

// Pas encore de liste complète : liste incomplète gardée 6 h seulement. Cette durée
// s'applique aussi à la page : elle se complète dans la demi-journée qui suit le retour de
// la source, sans épuiser le quota d'écritures de Vercel si la panne dure plusieurs jours.
const cachedPartialJobs = unstable_cache(async (keyword: string, location: string) =>
  (await loadJobs(keyword, location)).jobs, ['offres-metier-ville-incomplet-v2'], { revalidate: 21600 })

async function cachedJobs(keyword: string, location: string): Promise<{ jobs: PageJob[]; partial: boolean }> {
  try {
    return { jobs: await cachedCompleteJobs(keyword, location), partial: false }
  } catch (err) {
    if (!(err instanceof PartialResultError)) throw err
    return { jobs: await cachedPartialJobs(keyword, location), partial: true }
  }
}

// cache() : generateMetadata et la page partagent le même résultat pendant un rendu
export const getJobsForPage = cache(async (keyword: string, location: string): Promise<{ jobs: PageJob[]; failed: boolean; partial: boolean }> => {
  try {
    return { ...(await cachedJobs(keyword, location)), failed: false }
  } catch (err) {
    console.error('[offres] recherche impossible:', err instanceof Error ? err.message : err)
    return { jobs: [], failed: true, partial: false }
  }
})
