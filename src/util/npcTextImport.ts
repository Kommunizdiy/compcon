export interface NpcTextEntry {
  line: number
  text: string
  count: number
  className: string
  templates: string[]
  features: string[]
  error?: string
}

/** Only standalone quantity-prefixed lines are units; headings carry no meaning. */
export function parseNpcText(text: string): NpcTextEntry[] {
  return text.split(/\r?\n/).flatMap((text, index) => {
    const match = text.trim().match(/^\+?\s*(\d+)\s*[x×]\s+(.+)$/i)
    if (!match) return []
    const entry: NpcTextEntry = {
      line: index + 1,
      text: text.trim(),
      count: Number(match[1]),
      className: '',
      templates: [],
      features: [],
    }
    const body = match[2].match(/^([^()]+?)(?:\s*\(([^()]*)\))?\s*$/)
    if (!body || !Number.isSafeInteger(entry.count) || entry.count < 1 || entry.count > 100) {
      entry.error = 'invalid'
      return [entry]
    }
    entry.className = body[1].trim()
    if (/\s+Grunts?$/i.test(entry.className)) {
      entry.className = entry.className.replace(/\s+Grunts?$/i, '').trim()
      entry.templates.push('Grunt')
    }
    entry.features = (body[2] || '')
      .split(/[,;]/)
      .map(x => x.trim())
      .filter(Boolean)
    return [entry]
  })
}

export function normalizeNpcName(name: string): string {
  return name.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
}

/** Prefer exact names; plural fallback is only used when there is no exact match. */
export function matchNpcNames<T>(name: string, items: T[], names: (item: T) => string[]): T[] {
  const key = normalizeNpcName(name)
  const exact = items.filter(item => names(item).some(n => normalizeNpcName(n) === key))
  if (exact.length) return exact
  return items.filter(item => names(item).some(n => normalizeNpcName(n) + 's' === key))
}
