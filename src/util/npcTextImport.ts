export interface NpcTextEntry {
  line: number
  text: string
  count: number
  className: string
  templates: string[]
  features: string[]
  error?: string
  /** One of several classes offered as a choice ("Up to 4x A, B, and C"). */
  choice?: boolean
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
        /(?:^|:\s*)(?:up\s+to\s+)?\+?\d+\s*[x×]\s+(?!of\b)/i.test(next) ||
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
      const named = entries.filter(
        x =>
          sections.get(x) === section &&
          [normalizeNpcName(x.className), normalizeNpcName(x.className) + 's'].includes(targetName)
      )
      // "SENTINEL: Add ..." means the full NPC, not the Sentinel Grunts next to it
      const full = named.filter(x => !x.templates.includes('Grunt'))
      const targets = full.length ? full : named
      const additions = parseNpcAdditions(modification[2])
      entry.templates = additions.templates
      entry.features = additions.features
      if (!entry.templates.length && !entry.features.length) entry.error = 'invalid'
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
      entry.features = (body[2] || '')
        .split(/[,;]/)
        // "Operator options: Fade Generator" is a group label followed by the first option
        .map(x => x.replace(/^[^:]*\boptions?\s*:/i, '').trim())
        .filter(x => x && !/^(?:no more than\s+\d|see\s+(?:below|above)\b)/i.test(x))
      if (entry.className.includes(',')) {
        const limit = Number((body[2] || '').match(/no more than\s+(\d+)/i)?.[1] || entry.count)
        for (const option of splitChoice(entry, limit)) {
          extractTemplates(option, templateNames)
          entries.push(option)
          sections.set(option, section)
        }
        continue
      }
      extractTemplates(entry, templateNames)
    }
    entries.push(entry)
    sections.set(entry, section)
  }
  return entries
}

function extractTemplates(entry: NpcTextEntry, templateNames: string[]) {
  const sorted = [...templateNames].sort((a, b) => b.length - a.length)
  let name: string | undefined
  while (
    (name = sorted.find(x =>
      normalizeNpcName(entry.className).startsWith(normalizeNpcName(x) + ' ')
    ))
  ) {
    entry.templates.push(name)
    entry.className = entry.className.slice(name.length).trim()
  }
}

/** Spreads "4x A, B, and C" evenly over the classes, at most `limit` of each. */
function splitChoice(entry: NpcTextEntry, limit: number): NpcTextEntry[] {
  const options = entry.className
    .split(',')
    .flatMap(x =>
      x
        .trim()
        .replace(/^and\s+/i, '')
        .split(/\s+and\s+/i)
    )
    .filter(Boolean)
    .map(className => ({
      ...entry,
      className,
      count: 0,
      templates: [...entry.templates],
      features: [...entry.features],
      choice: true,
    }))
  let left = Math.min(entry.count, limit * options.length)
  for (let i = 0; left > 0; i = (i + 1) % options.length, left--) options[i].count++
  return options.filter(x => x.count > 0)
}

const ADDITION_KIND = 'template|trait|system|weapon|reaction|tech|feature'

/**
 * Splits "VETERAN template, +1 ACCURACY to HULL checks/saves, and ACROBAT trait".
 * "and" separates items only after a kind or an accuracy bonus, or in a plural list
 * ("ELITE and VETERAN templates"), so names containing "and" stay whole.
 * An item without a kind takes the kind of the next one that has it.
 */
export function parseNpcAdditions(text: string): { templates: string[]; features: string[] } {
  const boundary = new RegExp(`(\\b(?:${ADDITION_KIND})s?|checks\\s*/\\s*saves)\\s+and\\s+`, 'gi')
  const suffix = new RegExp(`^(.+?)\\s+(${ADDITION_KIND})(s?)$`, 'i')
  const items = text
    .replace(boundary, '$1, ')
    .split(/[,;]/)
    .map(x =>
      x
        .trim()
        .replace(/^and\s+/i, '')
        .replace(/\.$/, '')
    )
    .filter(Boolean)
  const templates: string[] = []
  const features: string[] = []
  let kind = 'feature'
  for (const item of items.reverse()) {
    if (parseNpcAccuracy(item)) {
      features.unshift(item)
      continue
    }
    const match = item.match(suffix)
    if (match) kind = match[2].toLowerCase()
    const names = match ? (match[3] ? match[1].split(/\s+and\s+/i) : [match[1]]) : [item]
    ;(kind === 'template' ? templates : features).unshift(...names)
  }
  return { templates, features }
}

export function normalizeNpcName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[–—]/g, '-')
    .replace(/[’‘]/g, "'")
    .replace(/\s*([/-])\s*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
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

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++)
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      )
    previous = current
  }
  return previous[b.length]
}

/** Typo fallback: the single closest name within roughly one edit per eight characters. */
export function findSimilarNpcName<T>(
  name: string,
  items: T[],
  names: (item: T) => string[]
): T | undefined {
  const key = normalizeNpcName(name)
  if (key.length < 6) return undefined
  const digits = (x: string) => x.replace(/\D/g, '')
  let best = Math.max(1, Math.floor(key.length / 8))
  let found: T[] = []
  for (const item of items) {
    const candidates = names(item)
      .map(normalizeNpcName)
      .filter(x => digits(x) === digits(key))
    const distance = Math.min(...candidates.map(x => editDistance(key, x)))
    if (distance < best) found = []
    if (distance <= best) {
      best = distance
      found.push(item)
    }
  }
  return found.length === 1 ? found[0] : undefined
}
