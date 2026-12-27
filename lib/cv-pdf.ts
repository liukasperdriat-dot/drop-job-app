import { extractText, getDocumentProxy } from 'unpdf'

// Lecture du texte d'un CV en PDF (remplissage express du profil).
// Côté serveur uniquement. Le fichier est lu en mémoire, jamais enregistré.

export const MAX_PDF_BYTES = 4 * 1024 * 1024 // sous la limite d'envoi de Vercel (4,5 Mo)
const MAX_PDF_PAGES = 10

export type PdfTextResult = { ok: true; text: string } | { ok: false; error: string }

const FALLBACK = 'Copiez plutôt le texte de votre CV dans la zone ci-dessous.'

export async function readPdfText(bytes: Uint8Array, minChars: number): Promise<PdfTextResult> {
  if (bytes.byteLength > MAX_PDF_BYTES) return { ok: false, error: `Fichier trop lourd (4 Mo maximum). ${FALLBACK}` }
  // Signature « %PDF- » : le nom et le type annoncés par le navigateur ne suffisent pas
  if (!new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) {
    return { ok: false, error: `Ce fichier n’est pas un PDF. Dans Word : Fichier → Enregistrer sous → PDF. ${FALLBACK}` }
  }

  let pdf: Awaited<ReturnType<typeof getDocumentProxy>> | null = null
  try {
    pdf = await getDocumentProxy(bytes)
    if (pdf.numPages > MAX_PDF_PAGES) return { ok: false, error: `Ce PDF dépasse ${MAX_PDF_PAGES} pages : envoyez uniquement votre CV.` }
    const { text } = await extractText(pdf, { mergePages: true })
    const clean = text.replace(/\u0000/g, '').trim()
    if (clean.length < minChars) {
      return { ok: false, error: `Ce PDF ne contient pas de texte lisible : c’est sans doute un scan ou une image. ${FALLBACK}` }
    }
    return { ok: true, text: clean }
  } catch (err) {
    if ((err as { name?: string })?.name === 'PasswordException') {
      return { ok: false, error: `Ce PDF est protégé par un mot de passe. ${FALLBACK}` }
    }
    return { ok: false, error: `Ce PDF est illisible ou endommagé. ${FALLBACK}` }
  } finally {
    await pdf?.loadingTask.destroy().catch(() => {})
  }
}
