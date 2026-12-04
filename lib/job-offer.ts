// Offre visée par une génération de CV ou de lettre, commune au navigateur et au serveur.
//
// Deux origines, même pipeline (mêmes quotas, mêmes restitutions, mêmes événements) :
// - « liste »   : offre choisie parmi les offres agrégées (France Travail, Adzuna, La Bonne Alternance) ;
// - « externe » : annonce trouvée ailleurs (LinkedIn, Indeed, Welcome to the Jungle…)
//                 et collée par l'utilisateur. Pas d'identifiant d'offre interne,
//                 entreprise facultative, texte minimum exigé.

export type OfferSource = 'liste' | 'externe'

export const OFFER_LIMITS = {
  title: 200,
  company: 200,
  description: 15000,
  /** Texte minimum d'une annonce collée : assez de matière pour adapter le CV */
  externalMinDescription: 200,
} as const

export type JobOffer = {
  jobTitle: string
  company: string // vide possible pour une offre externe
  jobDescription: string
  source: OfferSource
}

const field = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export function isOfferSource(v: unknown): v is OfferSource {
  return v === 'liste' || v === 'externe'
}

/** Ce qui manque pour lancer la génération (vide : l'offre est complète). */
export function offerProblems(offer: { jobTitle: string; company: string; jobDescription: string; source: OfferSource }): string[] {
  const problems: string[] = []
  if (!offer.jobTitle.trim()) problems.push('l’intitulé du poste')
  if (offer.source === 'liste' && !offer.company.trim()) problems.push('l’entreprise')
  const description = offer.jobDescription.trim()
  if (!description) problems.push('la description de l’offre')
  else if (offer.source === 'externe' && description.length < OFFER_LIMITS.externalMinDescription) {
    problems.push(`un texte d’annonce plus complet (${OFFER_LIMITS.externalMinDescription} caractères minimum)`)
  }
  return problems
}

/** Lecture et validation côté serveur du corps d'une requête de génération. */
export function parseOfferBody(body: unknown): { ok: true; offer: JobOffer } | { ok: false; error: string } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  const offer: JobOffer = {
    jobTitle: field(b.jobTitle, OFFER_LIMITS.title),
    company: field(b.company, OFFER_LIMITS.company),
    jobDescription: field(b.jobDescription, OFFER_LIMITS.description),
    source: isOfferSource(b.source) ? b.source : 'liste',
  }
  const problems = offerProblems(offer)
  if (problems.length) {
    const list = problems.join(', ').replace(/, ([^,]*)$/, ' et $1')
    return { ok: false, error: `Renseignez ${list}.` }
  }
  return { ok: true, offer }
}

/** Nom d'entreprise à donner à l'IA quand l'annonce ne le précise pas. */
export function companyForPrompt(offer: JobOffer): string {
  return offer.company || 'non précisée (annonce externe : déduis-la de la description si elle y figure, sinon ne la nomme pas)'
}

/**
 * Identifiant synthétique d'une offre externe, pour l'historique des candidatures :
 * stable pour une même annonce (évite les doublons), sans collision avec les
 * identifiants des offres agrégées (préfixe « externe: »).
 */
export async function externalOfferId(offer: { jobTitle: string; company: string; jobDescription: string }): Promise<string> {
  const text = [offer.jobTitle.trim().toLowerCase(), offer.company.trim().toLowerCase(), offer.jobDescription.trim().slice(0, 2000)].join('\n')
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  const hex = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
  return `externe:${hex.slice(0, 24)}`
}
