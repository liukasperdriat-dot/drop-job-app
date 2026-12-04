import type { Metadata } from 'next'
import SiteHeader from '@/components/SiteHeader'

// La page /jobs est un composant client : son titre et son canonical
// sont déclarés ici. Les pages /jobs/[slug] les remplacent par les leurs.
const TITLE = "Offres d'emploi en France | Drop-Job"
const DESCRIPTION =
  "Toutes les offres d'emploi et d'alternance France Travail, La Bonne Alternance et Adzuna réunies, sans doublons. Filtrez par ville, contrat et rayon, puis générez un CV adapté à chaque offre."

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/jobs' },
  openGraph: { title: TITLE, description: DESCRIPTION, url: '/jobs', type: 'website', siteName: 'Drop-Job', locale: 'fr_FR' },
  twitter: { card: 'summary_large_image', title: TITLE, description: DESCRIPTION },
}

// En-tête commun dans le layout : présent dès le HTML initial (la page est rendue côté navigateur)
export default function JobsLayout({ children }: { children: React.ReactNode }) {
  return <><SiteHeader />{children}</>
}
