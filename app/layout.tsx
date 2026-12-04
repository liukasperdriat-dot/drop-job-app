import type { Metadata, Viewport } from 'next'
import Script from 'next/script'
import { Analytics } from '@vercel/analytics/next'
import { Inter } from 'next/font/google'
import './globals.css'

// Police Inter hébergée par le site lui-même (téléchargée au build) :
// aucune requête vers les serveurs de Google lors des visites.
const inter = Inter({
  subsets: ['latin'],
  weight: ['300', '400', '500', '600', '700', '800'],
  variable: '--font-inter',
  display: 'swap',
})

export const viewport: Viewport = {
  themeColor: '#2563eb',
  width: 'device-width',
  initialScale: 1,
  // Pas de maximumScale : les visiteurs malvoyants doivent pouvoir zoomer.
  // (Le zoom automatique d'iOS sur les champs est déjà évité par leur taille de 16 px.)
}

export const metadata: Metadata = {
  // Pas de canonical ici : il serait hérité par toutes les pages et les
  // désignerait toutes comme des copies de l'accueil. Chaque page publique
  // déclare le sien (offres, pages légales).
  metadataBase: new URL('https://www.drop-job.fr'),
  title: 'Drop-Job — CV et lettre sur-mesure en 30 secondes',
  description:
    "Trouvez votre emploi ou votre alternance avec Drop-Job. Offres France Travail, La Bonne Alternance et Adzuna réunies. L'IA génère votre CV adapté pour chaque offre en un clic.",
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.png', type: 'image/png', sizes: '32x32' },
    ],
    // Icône d'écran d'accueil iPhone/iPad (180×180, fond opaque comme l'exige iOS)
    apple: { url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' },
  },
  // Aperçus de partage : image générée par app/opengraph-image.tsx (et par page
  // métier × ville) ; X reprend la même image en grand format.
  twitter: {
    card: 'summary_large_image',
    title: 'Drop-Job — CV et lettre sur-mesure en 30 secondes',
    description: "Trouvez votre emploi ou votre alternance avec Drop-Job. Offres France Travail, La Bonne Alternance et Adzuna réunies. L'IA génère votre CV adapté pour chaque offre en un clic.",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Drop-Job',
  },
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={inter.variable}>
      <head>
        <meta name="mobile-web-app-capable" content="yes" />
      </head>
      <body>
        {children}
        {/* Mesure d'audience Vercel : sans cookie ni identifiant stocké sur l'appareil */}
        <Analytics />
        <Script
          id="register-sw"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                var registerSW = function () {
                  navigator.serviceWorker.register('/sw.js')
                    .catch(function (err) { console.error('SW registration failed:', err) })
                }
                // Le script peut s'exécuter après l'événement « load » : on enregistre alors tout de suite
                if (document.readyState === 'complete') registerSW()
                else window.addEventListener('load', registerSW)
              }
            `,
          }}
        />
      </body>
    </html>
  )
}
