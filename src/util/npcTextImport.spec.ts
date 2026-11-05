import { describe, expect, it } from 'vitest'
import { matchNpcNames, parseNpcText, parseNpcAccuracy } from './npcTextImport'

describe('NPC text import', () => {
  const scenario = `FOR 3 PCS: 1x HIVE (Driving Swarm, Seeker Cloud)
1x VETERAN RAINMAKER (+1 ACCURACY to
AGILITY checks/saves, Hades Missiles,
Lightning Reflexes)
1x ELITE SENTINEL (Punisher
Ammunition, Rapid Response)
1x SPECTER (Weakness Analyzer)
FOR 4 PCS: SENTINEL: Add COMMANDER template and
QUICK MARCH trait.
+1x ARCHER (Impending Threat)
FOR 5 PCS: RAINMAKER: Add ELITE template and
ENDLESS RAIN trait.
+1x RONIN (Chaff Launchers)
+2x ASSAULT GRUNTS`

  it.each([
    [3, 4],
    [4, 5],
    [5, 8],
  ])('builds cumulative forces for %i PCs', (pcs, count) => {
    const rows = parseNpcText(scenario, pcs)
    expect(rows.some(x => x.error)).toBe(false)
    expect(rows.reduce((sum, x) => sum + x.count, 0)).toBe(count)
    expect(rows.find(x => x.className === 'RAINMAKER')).toMatchObject({
      templates: pcs === 5 ? ['Veteran', 'ELITE'] : ['Veteran'],
      features: expect.arrayContaining([
        '+1 ACCURACY to AGILITY checks/saves',
        'Hades Missiles',
        'Lightning Reflexes',
      ]),
    })
    expect(rows.find(x => x.className === 'SENTINEL')).toMatchObject({
      templates: pcs >= 4 ? ['Elite', 'COMMANDER'] : ['Elite'],
      features: expect.arrayContaining([
        'Punisher Ammunition',
        'Rapid Response',
        ...(pcs >= 4 ? ['QUICK MARCH'] : []),
      ]),
    })
  })
  it('accepts arbitrary prefixes and resets PC scope at section headings', () => {
    expect(parseNpcText('Anything: 2x ASSAULTS (Rank Discipline)', 3)[0].count).toBe(2)
    const rows = parseNpcText('FOR 5 PCS: +1x HIVE\nREINFORCEMENTS\nFOR 3–4 PCS: 1x PRIEST', 3)
    expect(rows.map(x => x.className)).toEqual(['PRIEST'])
  })
  it('blocks ambiguous or missing modification targets', () => {
    expect(parseNpcText('2x SENTINEL\nSENTINEL: Add COMMANDER template.')[1].error).toBe('target')
    expect(parseNpcText('RAINMAKER: Add ELITE template.')[0].error).toBe('target')
  })
  it('parses HASE accuracy without turning it into a flat stat bonus', () => {
    expect(parseNpcAccuracy('+1 ACCURACY to AGILITY checks/saves')).toEqual({
      stat: 'agility',
      accuracy: 1,
    })
    expect(parseNpcAccuracy('Hades Missiles')).toBeUndefined()
  })

  it('extracts units after prefixes and ignores unrelated headings', () => {
    const rows = parseNpcText(`SITREP: Holdout (Lancer, p. 272)
ENEMY FORCES
FOR 3 PCS: 2x ASSAULTS (Rank Discipline)
1x BASTION (Deathcounter)
REINFORCEMENTS
FOR 5 PCS: +2x ASSAULT Grunts
+2x RONIN Grunts`)
    expect(rows.map(x => [x.count, x.className, x.templates, x.features])).toEqual([
      [2, 'ASSAULTS', [], ['Rank Discipline']],
      [1, 'BASTION', [], ['Deathcounter']],
      [2, 'ASSAULT', ['Grunt'], []],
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
