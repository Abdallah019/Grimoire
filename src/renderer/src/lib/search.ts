/**
 * Shared match scoring for the command palette and history picker.
 * Higher is better; -1 means no match. No dependencies by design (ADR 0003).
 */

/**
 * Normalize text for matching. Lower-cases (Latin) and folds Arabic so that
 * searching works regardless of diacritics or letter variants (gap 41):
 * - strips tashkīl (harakāt)
 * - alef variants أ إ آ ٱ → ا
 * - tāʼ marbūṭa ة → ه, alef maqṣūra ى → ي, hamza-on-w/y ؤ ئ → و ي
 */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْٰ]/g, '') // tashkīl + dagger alef
    .replace(/[أإآٱ]/g, 'ا') // alef variants → ا
    .replace(/ة/g, 'ه') // ة → ه
    .replace(/ى/g, 'ي') // ى → ي
    .replace(/ؤ/g, 'و') // ؤ → و
    .replace(/ئ/g, 'ي') // ئ → ي
    .normalize('NFKC')
}

export function score(query: string, text: string): number {
  const q = normalize(query)
  const t = normalize(text)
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

/** Convenience: normalized substring test (for the sidebar filter). */
export function matches(query: string, text: string | undefined): boolean {
  if (!query) return true
  if (!text) return false
  return normalize(text).includes(normalize(query))
}
