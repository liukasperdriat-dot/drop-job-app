import { Resend } from 'resend'
import { CONTACT_EMAIL } from './contact'
import { siteUrl, unsubscribeOneClickUrl, unsubscribePageUrl } from './unsubscribe'

// E-mails de relance (profil incomplet, paiement abandonné, passage Premium).
// Chacun contient un lien de désinscription et l'en-tête List-Unsubscribe
// (désinscription en un clic depuis Gmail, Outlook, Apple Mail…).

export type ReminderKind = 'profile_incomplete_d1' | 'checkout_abandoned_d1' | 'premium_d1' | 'premium_d3'

let resend: Resend | null = null
function getResend(): Resend | null {
  if (!process.env.RESEND_API_KEY) return null
  if (!resend) resend = new Resend(process.env.RESEND_API_KEY)
  return resend
}

export function canSendEmails(): boolean {
  return !!process.env.RESEND_API_KEY
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string))
}

type Content = { subject: string; preheader: string; title: string; paragraphs: string[]; bullets?: string[]; cta: { label: string; path: string } }

function content(kind: ReminderKind, firstName: string): Content {
  const hello = firstName ? `Bonjour ${firstName},` : 'Bonjour,'
  switch (kind) {
    case 'profile_incomplete_d1':
      return {
        subject: 'Votre profil Drop-Job en 10 secondes',
        preheader: 'Collez votre CV actuel, l’IA remplit votre profil pour vous.',
        title: 'Il ne manque que votre profil',
        paragraphs: [
          hello,
          'Votre compte Drop-Job est prêt, mais votre profil est encore vide : c’est lui qui permet à l’IA d’écrire un CV adapté à chaque offre.',
          'Le plus rapide : ouvrez votre profil, collez le texte de votre CV actuel ou de votre profil LinkedIn dans « Remplissage express par IA », et le formulaire se remplit tout seul en 10 secondes. Vous n’avez plus qu’à vérifier et enregistrer.',
          'Votre premier CV sur-mesure est ensuite gratuit.',
          'Une question ou un blocage ? Répondez simplement à cet e-mail.',
        ],
        cta: { label: 'Remplir mon profil en 10 secondes', path: '/profile' },
      }
    case 'checkout_abandoned_d1':
      return {
        subject: 'Votre abonnement Drop-Job n’a pas été finalisé',
        preheader: 'Aucun montant n’a été débité. Vous pouvez aussi commencer gratuitement.',
        title: 'Votre abonnement n’est pas finalisé',
        paragraphs: [
          hello,
          'Vous avez ouvert la page de paiement de Drop-Job Premium sans aller au bout. Aucun montant n’a été débité.',
          'Si vous hésitez, commencez gratuitement : vous avez droit à un CV sur-mesure par mois, sans carte bancaire, depuis la page « Créer mon CV ».',
          'Si vous voulez reprendre, deux formules donnent le même accès : 9,90 € par mois, ou 3,49 € par semaine. Les deux se renouvellent automatiquement et se résilient à tout moment depuis votre tableau de bord.',
          'Une question ou un blocage ? Répondez simplement à cet e-mail.',
        ],
        cta: { label: 'Revoir les formules', path: '/pricing' },
      }
    case 'premium_d1':
      return {
        subject: 'Votre CV est prêt : et pour les prochaines offres ?',
        preheader: 'CV et lettres illimités, modèles Moderne et Minimaliste.',
        title: 'Une candidature, c’est bien. Dix, c’est mieux.',
        paragraphs: [
          hello,
          'Vous avez généré votre CV gratuit du mois sur Drop-Job. Pour multiplier vos chances, chaque offre mérite son propre CV, adapté à ses mots-clés.',
          'Avec Drop-Job Premium :',
        ],
        bullets: [
          'CV et lettres de motivation illimités, adaptés à chaque offre',
          'Les modèles Moderne et Minimaliste, en plus du Classique',
          'Des PDF sans mention Drop-Job',
        ],
        cta: { label: 'Débloquer les candidatures illimitées', path: '/pricing' },
      }
    case 'premium_d3':
      return {
        subject: 'Encore des offres à viser ?',
        preheader: 'Dès 3,49 € la semaine, sans engagement.',
        title: 'Postulez partout où ça compte',
        paragraphs: [
          hello,
          'Les recruteurs reçoivent des dizaines de CV par offre : un CV qui reprend les mots-clés de l’annonce passe plus souvent les filtres.',
          'Drop-Job Premium vous donne des CV et des lettres illimités, les modèles Moderne et Minimaliste et des PDF sans mention. Le pass semaine est à 3,49 €, le mensuel à 9,90 €, sans engagement et résiliable en un clic.',
        ],
        cta: { label: 'Voir les tarifs', path: '/pricing' },
      }
  }
}

function utm(path: string, kind: ReminderKind): string {
  const url = new URL(siteUrl(path))
  url.searchParams.set('utm_source', 'email')
  url.searchParams.set('utm_medium', 'relance')
  url.searchParams.set('utm_campaign', kind)
  return url.toString()
}

function buildHtml(c: Content, ctaUrl: string, unsubscribeUrl: string): string {
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#3a3a3c;">${escapeHtml(t)}</p>`
  const bullets = c.bullets?.length
    ? `<ul style="margin:0 0 20px;padding-left:20px;font-size:15px;line-height:1.7;color:#3a3a3c;">${c.bullets.map(b => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`
    : ''
  return `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /><title>${escapeHtml(c.subject)}</title></head>
<body style="margin:0;padding:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(c.preheader)}</span>
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f5f5f7;padding:32px 16px;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden;">
      <tr><td style="padding:28px 36px 0;font-size:17px;font-weight:600;color:#1d1d1f;">drop-job</td></tr>
      <tr><td style="padding:20px 36px 8px;">
        <h1 style="margin:0 0 20px;font-size:24px;line-height:1.25;font-weight:700;color:#1d1d1f;">${escapeHtml(c.title)}</h1>
        ${c.paragraphs.map(p).join('\n        ')}
        ${bullets}
        <table cellpadding="0" cellspacing="0" role="presentation" style="margin:8px 0 24px;"><tr><td style="border-radius:12px;background:#0071e3;">
          <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:14px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${escapeHtml(c.cta.label)}</a>
        </td></tr></table>
      </td></tr>
      <tr><td style="padding:20px 36px 28px;border-top:1px solid #e8e8ed;font-size:12px;line-height:1.6;color:#86868b;">
        Vous recevez cet e-mail car vous avez un compte sur drop-job.fr.
        Vous ne souhaitez plus recevoir ces conseils ? <a href="${escapeHtml(unsubscribeUrl)}" style="color:#86868b;">Se désinscrire des relances</a>.
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`
}

function buildText(c: Content, ctaUrl: string, unsubscribeUrl: string): string {
  return [
    c.title,
    '',
    ...c.paragraphs.flatMap(t => [t, '']),
    ...(c.bullets?.length ? [...c.bullets.map(b => `- ${b}`), ''] : []),
    `${c.cta.label} : ${ctaUrl}`,
    '',
    '—',
    `Vous recevez cet e-mail car vous avez un compte sur drop-job.fr. Se désinscrire des relances : ${unsubscribeUrl}`,
  ].join('\n')
}

/** Envoie une relance. Renvoie l'identifiant Resend, ou lève une erreur. */
export async function sendReminder(kind: ReminderKind, to: string, userId: string, firstName: string): Promise<string | null> {
  const client = getResend()
  if (!client) throw new Error('RESEND_API_KEY manquante')
  const c = content(kind, escapeName(firstName))
  const ctaUrl = utm(c.cta.path, kind)
  const pageUrl = unsubscribePageUrl(userId)
  const { data, error } = await client.emails.send({
    from: 'Drop-Job <noreply@drop-job.fr>',
    replyTo: CONTACT_EMAIL,
    to,
    subject: c.subject,
    html: buildHtml(c, ctaUrl, pageUrl),
    text: buildText(c, ctaUrl, pageUrl),
    headers: {
      'List-Unsubscribe': `<${unsubscribeOneClickUrl(userId)}>`,
      'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    },
    tags: [{ name: 'campaign', value: kind }],
  })
  if (error) throw new Error(error.message)
  return data?.id ?? null
}

// Prénom affiché : court, sans caractères de contrôle (l'HTML est échappé à l'affichage)
function escapeName(name: string): string {
  return name.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 40)
}

/** Aperçu d'une relance (sans envoi), pour les tests. */
export function previewReminder(kind: ReminderKind, firstName: string, userId: string) {
  const c = content(kind, escapeName(firstName))
  const ctaUrl = utm(c.cta.path, kind)
  const pageUrl = unsubscribePageUrl(userId)
  return { subject: c.subject, html: buildHtml(c, ctaUrl, pageUrl), text: buildText(c, ctaUrl, pageUrl) }
}
