export interface NpcTextEntry {
  line: number
  text: string
  count: number
  className: string
  templates: string[]
  features: string[]
  error?: string
}

/** PC thresholds are cumulative; unrelated prefixes do not affect unit matching. */
export function parseNpcText(
  text: string,
  pcs = 5,
  templateNames: string[] = [
    'Veteran',
    'Elite',
    'Commander',
    'Grunt',
    'Ultra',
    'Exotic',
    'Mercenary',
    'Pirate',
    'Spacer',
  ]
): NpcTextEntry[] {
  const entries: NpcTextEntry[] = []
  let minimum = 0
  let section = 0
  const sections = new Map<NpcTextEntry, number>()
  const lines = text.split(/\r?\n/)
  for (let i = 0; i < lines.length; i++) {
    const line = i + 1
    let raw = lines[i].trim()
    if (/^(?:ENEMY FORCES|REINFORCEMENTS|ALLIED FORCES)\s*$/i.test(raw)) {
      minimum = 0
      section++
      continue
    }
    const condition = raw.match(/\bFOR\s+(\d+)(?:\s*[-–—]\s*\d+)?\s+PCS?\s*:/i)
    if (condition) {
      minimum = Number(condition[1])
      raw = raw.slice(condition.index! + condition[0].length).trim()
    }
    // Join wrapped option lists and Add instructions, without swallowing the next unit/condition.
    while (
      i + 1 < lines.length &&
      ((raw.match(/\(/g)?.length || 0) > (raw.match(/\)/g)?.length || 0) ||
        (/:\s*Add\b/i.test(raw) && !/\.\s*$/.test(raw)))
    ) {
      const next = lines[i + 1].trim()
      if (
        /\bFOR\s+\d+.*PCS?\s*:/i.test(next) ||
        /(?:^|:\s*)\+?\d+\s*[x×]\s+/i.test(next) ||
        /^(?:ENEMY FORCES|REINFORCEMENTS|ALLIED FORCES)$/i.test(next)
      )
        break
      raw += ' ' + next
      i++
    }
    if (minimum > pcs) continue
    const match = raw.match(/(?:^|[^\w])\+?\s*(\d+)\s*[x×]\s+(.+)$/i)
    const modification = raw.match(/(?:^|:)\s*([^:]+):\s*Add\s+(.+?)\.?$/i)
    if (!match && !modification) continue
    const entry: NpcTextEntry = {
      line,
      text: raw,
      count: match ? Number(match[1]) : 0,
      className: '',
      templates: [],
      features: [],
    }
    if (modification) {
      const targetName = normalizeNpcName(modification[1])
      const targets = entries.filter(
        x =>
          sections.get(x) === section &&
          [normalizeNpcName(x.className), normalizeNpcName(x.className) + 's'].includes(targetName)
      )
      const clauses = modification[2].split(/\s+and\s+/i)
      for (const clause of clauses) {
        const part = clause.trim().match(/^(.+?)\s+(template|trait)\.?$/i)
        if (!part) {
          entry.error = 'invalid'
          break
        }
        if (part[2].toLowerCase() === 'template') entry.templates.push(part[1])
        else entry.features.push(part[1])
      }
      if (targets.length !== 1 || targets[0].count !== 1) entry.error = 'target'
      if (entry.error) entries.push(entry)
      else {
        const target = targets[0]
        target.templates = [...new Set([...target.templates, ...entry.templates])]
        target.features = [...new Set([...target.features, ...entry.features])]
        target.text += ' → ' + raw
      }
      continue
    }
    const body = match![2].match(/^([^()]+?)(?:\s*\(([^()]*)\))?\s*$/)
    if (!body || !Number.isSafeInteger(entry.count) || entry.count < 1 || entry.count > 100)
      entry.error = 'invalid'
    else {
      entry.className = body[1].trim()
      if (/\s+Grunts?$/i.test(entry.className)) {
        entry.className = entry.className.replace(/\s+Grunts?$/i, '').trim()
        entry.templates.push('Grunt')
      }
      let found = true
      while (found) {
        found = false
        for (const name of [...templateNames].sort((a, b) => b.length - a.length)) {
          if (normalizeNpcName(entry.className).startsWith(normalizeNpcName(name) + ' ')) {
            entry.templates.push(name)
            entry.className = entry.className.slice(name.length).trim()
            found = true
            break
          }
        }
      }
      entry.features = (body[2] || '')
        .split(/[,;]/)
        .map(x => x.trim())
        .filter(Boolean)
    }
    entries.push(entry)
    sections.set(entry, section)
  }
  return entries
}

export function normalizeNpcName(name: string): string {
  return name.toLowerCase().replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
}

export function parseNpcAccuracy(text: string): { stat: string; accuracy: number } | undefined {
  const match = text.match(
    /^\+(\d+)\s+ACCURACY\s+to\s+(HULL|AGILITY|SYSTEMS|ENGINEERING)\s+checks\s*\/\s*saves$/i
  )
  if (!match) return undefined
  return { stat: match[2].toLowerCase(), accuracy: Number(match[1]) }
}

/** Prefer exact names; plural fallback is only used when there is no exact match. */
export function matchNpcNames<T>(name: string, items: T[], names: (item: T) => string[]): T[] {
  const key = normalizeNpcName(name)
  const exact = items.filter(item => names(item).some(n => normalizeNpcName(n) === key))
  if (exact.length) return exact
  return items.filter(item => names(item).some(n => normalizeNpcName(n) + 's' === key))
}
