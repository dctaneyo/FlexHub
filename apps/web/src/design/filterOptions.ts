export interface FilterableOption {
  value: string
  label: string
  /** Extra text to search, such as the grid name behind a preferred name. */
  keywords?: string
}

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)

/**
 * Narrows options as someone types. Best matches first: label starts with the text, then a
 * word in the label or keywords starts with it, then it appears anywhere. Ties keep the
 * original order.
 */
export function filterOptions<T extends FilterableOption>(
  options: readonly T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...options]

  const ranked: Array<{ option: T; rank: number; index: number }> = []
  options.forEach((option, index) => {
    const label = option.label.toLowerCase()
    const haystack = `${label} ${(option.keywords ?? '').toLowerCase()}`
    let rank: number | null = null
    if (label.startsWith(q)) rank = 0
    else if (words(haystack).some((word) => word.startsWith(q))) rank = 1
    else if (haystack.includes(q)) rank = 2
    if (rank !== null) ranked.push({ option, rank, index })
  })
  return ranked.sort((a, b) => a.rank - b.rank || a.index - b.index).map((r) => r.option)
}
