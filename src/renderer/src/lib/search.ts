/**
 * Shared lightweight match scoring for the command palette and history picker.
 * Higher is better; -1 means no match. No dependencies by design (ADR 0003).
 */
export function score(query: string, text: string): number {
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  if (t === q) return 100
  if (t.startsWith(q)) return 80
  if (t.includes(q)) return 60
  // subsequence
  let qi = 0
  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] === q[qi]) qi++
  }
  return qi === q.length ? 40 : -1
}
