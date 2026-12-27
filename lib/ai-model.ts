// Modèle OpenAI utilisé pour les CV, les lettres et l'import de profil.
// gpt-4o-mini est arrêté par OpenAI le 14 janvier 2027 ; gpt-6-luna est son remplaçant.
// Ce modèle exige `max_completion_tokens` (et non `max_tokens`) et réfléchit par
// défaut : 'none' garde des réponses rapides et sans surcoût.
export const AI_MODEL = { model: 'gpt-6-luna', reasoning_effort: 'none' } as const
