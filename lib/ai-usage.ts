import { createAdminClient } from '@/lib/supabase/admin'

// Limite d'utilisation des fonctions IA (protection contre les abus de l'API OpenAI).
// Chaque appel est noté dans la table public.ai_usage (cf. supabase/ai-usage.sql),
// lue et écrite uniquement avec la clé service_role.
//
// Si la table est absente ou inaccessible, l'appel est autorisé (et l'erreur
// journalisée) : une panne de comptage ne doit pas bloquer les utilisateurs.

export type AiUsageKind = 'profile_import' | 'letter_preview'

// Ticket renvoyé quand l'appel est autorisé : release() rend l'utilisation
// (génération IA échouée). Toujours « vrai » : `if (!ticket)` reste valable.
export type AiUsageTicket = { release: () => Promise<void> }
const NO_OP_TICKET: AiUsageTicket = { release: async () => {} }

export async function consumeAiUsage(
  userId: string,
  kind: AiUsageKind,
  max: number,
  windowMs: number,
): Promise<AiUsageTicket | false> {
  try {
    const admin = createAdminClient()
    const since = new Date(Date.now() - windowMs).toISOString()

    const { count, error } = await admin
      .from('ai_usage')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('kind', kind)
      .gte('created_at', since)

    if (error) {
      console.error('[ai-usage] lecture impossible:', error.code, error.message)
      return NO_OP_TICKET
    }
    if ((count ?? 0) >= max) return false

    const { data: row, error: insertError } = await admin.from('ai_usage').insert({ user_id: userId, kind }).select('id').maybeSingle()
    if (insertError || !row) {
      if (insertError) console.error('[ai-usage] écriture impossible:', insertError.code, insertError.message)
      return NO_OP_TICKET
    }
    let released = false
    return {
      release: async () => {
        if (released) return
        released = true
        const { error: deleteError } = await admin.from('ai_usage').delete().eq('id', row.id)
        if (deleteError) console.error('[ai-usage] restitution impossible:', deleteError.code, deleteError.message)
      },
    }
  } catch (err) {
    console.error('[ai-usage] erreur:', err instanceof Error ? err.message : err)
    return NO_OP_TICKET
  }
}
