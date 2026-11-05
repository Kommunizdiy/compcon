import { describe, expect, it } from 'vitest'
import { matchNpcNames, parseNpcText } from './npcTextImport'

describe('NPC text import', () => {
  it('ignores headings including quantity-prefixed text within a PC heading', () => {
    const rows = parseNpcText(`SITREP: Holdout (Lancer, p. 272)
ENEMY FORCES
FOR 3 PCS: 2x ASSAULTS (Rank Discipline)
1x BASTION (Deathcounter)
REINFORCEMENTS
FOR 5 PCS: +2x ASSAULT Grunts
+2x RONIN Grunts`)
    expect(rows.map(x => [x.count, x.className, x.templates, x.features])).toEqual([
      [1, 'BASTION', [], ['Deathcounter']],
      [2, 'RONIN', ['Grunt'], []],
    ])
  })
  it('parses quantities, plural classes, optional features and Grunts', () => {
    expect(
      parseNpcText(
        '  +2x ASSAULTS (Rank Discipline)\r\n1x PRIEST (Empowered Shield)\n+2x ASSAULT Grunts\n1× HIVE'
      )[0]
    ).toMatchObject({ count: 2, className: 'ASSAULTS', features: ['Rank Discipline'] })
    expect(parseNpcText('+2x ASSAULT Grunts')[0]).toMatchObject({
      count: 2,
      className: 'ASSAULT',
      templates: ['Grunt'],
    })
  })
  it('reports invalid quantities and malformed feature lists', () => {
    for (const line of ['0x ASSAULT', '101x ASSAULT', '1x PRIEST (Shield']) {
      expect(parseNpcText(line)[0].error).toBe('invalid')
    }
  })
  it('matches original and localized names, preserves ambiguity and prefers exact names', () => {
    const items = [{ names: ['Assault', 'Штурмовик'] }, { names: ['Assaults'] }]
    expect(matchNpcNames('ASSAULTS', items, x => x.names)).toEqual([items[1]])
    expect(matchNpcNames('штурмовик', items, x => x.names)).toEqual([items[0]])
    expect(matchNpcNames('Assaults', [items[0]], x => x.names)).toEqual([items[0]])
    expect(matchNpcNames('Assault', [items[0], items[0]], x => x.names)).toHaveLength(2)
    expect(matchNpcNames('Unknown', items, x => x.names)).toEqual([])
  })
})
