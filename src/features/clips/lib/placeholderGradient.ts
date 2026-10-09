/**
 * Deterministic placeholder gradient (docs §16). Two hues are chosen from a
 * hash of the campaign id, so a campaign without a banner always looks the same
 * on every device and after every reload - no random gradient, no layout shift.
 *
 * Lives in lib rather than in ClipCampaignCard so the campaign detail screen
 * can reuse the exact same banner treatment without importing a component file
 * for a pure function (and without tripping react-refresh's one-export rule).
 */
export function placeholderGradient(id: string): string {
  let hash = 0
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  const from = hash % 4
  const via = (hash >> 3) % 3
  const stops = [
    'from-violet-500/25',
    'from-sky-500/25',
    'from-emerald-500/25',
    'from-amber-500/25',
  ]
  const mids = ['via-surface', 'via-slate-500/15', 'via-surface-secondary']
  return `bg-gradient-to-br ${stops[from]} ${mids[via]} to-muted/25`
}
