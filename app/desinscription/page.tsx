import type { Metadata } from 'next'
import Link from 'next/link'
import SiteHeader from '@/components/SiteHeader'
import { isValidUnsubscribe } from '@/lib/email/unsubscribe'

export const metadata: Metadata = {
  title: 'Désinscription des relances | Drop-Job',
  robots: { index: false, follow: false },
}

// Page ouverte depuis le lien « Se désinscrire des relances » d'un e-mail.
// La désinscription demande un clic de confirmation (bouton), pour qu'un
// logiciel qui ouvre automatiquement les liens ne désinscrive personne.

type Search = { u?: string; t?: string; status?: string }

export default async function DesinscriptionPage({ searchParams }: { searchParams: Promise<Search> }) {
  const { u, t, status } = await searchParams
  const valid = isValidUnsubscribe(u, t)

  let title = 'Se désinscrire des relances'
  let body: React.ReactNode = null

  if (status === 'ok') {
    title = 'C’est fait'
    body = <p className="mt-3 text-[15px] text-[#6e6e73]">Vous ne recevrez plus d’e-mails de relance de Drop-Job. Les e-mails liés à votre compte (paiement, sécurité) restent envoyés si nécessaire.</p>
  } else if (status === 'erreur') {
    body = <p className="mt-3 text-[15px] text-[#6e6e73]">La désinscription n’a pas pu être enregistrée. Réessayez dans un instant depuis le lien de l’e-mail.</p>
  } else if (status === 'invalide' || !valid) {
    title = 'Lien invalide'
    body = <p className="mt-3 text-[15px] text-[#6e6e73]">Ce lien de désinscription est incomplet ou a été modifié. Utilisez le lien présent en bas de l’e-mail reçu.</p>
  } else {
    body = (
      <>
        <p className="mt-3 text-[15px] text-[#6e6e73]">
          Vous ne recevrez plus les conseils et rappels de Drop-Job (profil à compléter, offres Premium). Votre compte et vos CV ne sont pas modifiés.
        </p>
        <form method="post" action="/api/email/unsubscribe" className="mt-6">
          <input type="hidden" name="u" value={u} />
          <input type="hidden" name="t" value={t} />
          <input type="hidden" name="source" value="page" />
          <button type="submit" className="inline-flex min-h-[44px] items-center rounded-full bg-[#0071e3] px-6 text-sm font-semibold text-white hover:bg-[#0062c4]">
            Confirmer la désinscription
          </button>
        </form>
      </>
    )
  }

  return (
    <div className="min-h-screen bg-[#f5f5f7] text-[#1d1d1f] antialiased">
      <SiteHeader />
      <main className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {body}
        <p className="mt-8 text-sm">
          <Link href="/" className="text-[#0071e3] no-underline hover:underline">Retour à l’accueil</Link>
        </p>
      </main>
    </div>
  )
}
