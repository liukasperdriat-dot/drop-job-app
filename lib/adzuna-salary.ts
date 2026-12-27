// Adzuna annonce des salaires annuels, mais transmet souvent le montant brut de
// l'annonce : 12 (par heure), 1550 (par mois) ou 24000 (par an), sans préciser l'unité.
// On la déduit de l'ordre de grandeur, et on n'affiche rien si elle est ambiguë.

const UNITS = [
  { label: 'h', min: 8, max: 100, perYear: 1607 },          // temps plein légal (35 h)
  { label: 'mois', min: 1_000, max: 6_000, perYear: 12 },
  { label: 'an', min: 10_000, max: 500_000, perYear: 1 },
] as const

const amount = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 })

export type AdzunaSalary = {
  text: string            // « 1 550 € / mois », « 24k€ — 30k€ / an » ou « Salaire NC »
  min: number | null      // ramené à l'année, pour le filtre de salaire
  max: number | null
  converted: boolean      // true : montant annuel calculé, à exclure des statistiques
}

export function parseAdzunaSalary(rawMin: unknown, rawMax: unknown): AdzunaSalary {
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)
  const min = num(rawMin) ?? num(rawMax)
  const max = num(rawMax) ?? min
  const unit = min != null && max != null
    ? UNITS.find(u => min >= u.min && max <= u.max && min <= max)
    : undefined
  if (min == null || max == null || !unit) return { text: 'Salaire NC', min: null, max: null, converted: false }

  const show = (v: number) => (unit.label === 'an' ? `${Math.round(v / 1000)}k€` : `${amount.format(v)} €`)
  const [a, b] = [show(min), show(max)]
  return {
    text: `${a === b ? a : `${a} — ${b}`} / ${unit.label}`,
    min: Math.round(min * unit.perYear),
    max: Math.round(max * unit.perYear),
    converted: unit.perYear !== 1,
  }
}
