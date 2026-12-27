<template>
  <v-container>
    <p class="mb-4">{{ $t('gm.npcTextImport.help') }}</p>
    <div class="d-flex flex-wrap ga-6 mb-4">
      <div>
        <div class="text-caption mb-1">{{ $t('gm.npcTextImport.tier') }}</div>
        <v-btn-toggle
          v-model="tier"
          density="compact"
          color="accent"
          variant="outlined"
          divided
          mandatory
          :disabled="importing"
          :aria-label="$t('gm.npcTextImport.tier')"
        >
          <v-btn
            v-for="n in 3"
            :key="n"
            :value="n"
            min-width="40"
            class="px-0"
          >
            {{ n }}
          </v-btn>
        </v-btn-toggle>
      </div>
      <div>
        <div class="text-caption mb-1">{{ $t('gm.npcTextImport.pcs') }}</div>
        <v-btn-toggle
          v-model="pcs"
          density="compact"
          color="accent"
          variant="outlined"
          divided
          mandatory
          :disabled="importing"
          :aria-label="$t('gm.npcTextImport.pcs')"
        >
          <v-btn
            v-for="n in 8"
            :key="n"
            :value="n"
            min-width="40"
            class="px-0"
          >
            {{ n }}
          </v-btn>
        </v-btn-toggle>
      </div>
    </div>
    <v-text-field
      v-model="folder"
      :label="$t('gm.npcTextImport.folder')"
      :hint="$t('gm.npcTextImport.folderHelp')"
      persistent-hint
      :disabled="importing"
      class="mb-4"
    />
    <v-textarea
      v-model="text"
      :label="$t('gm.npcTextImport.text')"
      :placeholder="$t('gm.npcTextImport.example')"
      rows="10"
      :disabled="importing"
    />
    <v-alert
      v-if="text.trim() && !rows.length"
      type="info"
      class="mb-4"
    >
      {{ $t('gm.npcTextImport.empty') }}
    </v-alert>
    <v-list v-if="rows.length">
      <v-list-item
        v-for="(row, index) in rows"
        :key="index"
      >
        <v-list-item-title>{{ row.entry.text }}</v-list-item-title>
        <v-list-item-subtitle
          v-if="row.errors.length"
          class="text-error"
        >
          {{ $t('gm.npcTextImport.skipped') }}: {{ row.errors.join('; ') }}
        </v-list-item-subtitle>
        <v-list-item-subtitle v-else>
          {{
            `${row.entry.choice ? '≤ ' : ''}${row.entry.count} × ${row.npcClass?.Name}${row.templates.length ? ' · ' + row.templates.map(x => x.Name).join(', ') : ''}${row.features.length ? ' (' + row.features.map(x => x.Name).join(', ') + ')' : ''}`
          }}
        </v-list-item-subtitle>
        <div
          v-for="warning in row.warnings"
          :key="warning"
          class="text-caption text-warning"
        >
          {{ warning }}
        </div>
      </v-list-item>
    </v-list>
    <v-alert
      v-if="hasProblems && total > 0"
      type="warning"
      class="my-4"
    >
      {{ $t('gm.npcTextImport.partial') }}
    </v-alert>
    <v-alert
      v-if="total > 200"
      type="error"
      class="my-4"
    >
      {{ $t('gm.npcTextImport.limit') }}
    </v-alert>
    <cc-button
      color="accent"
      :disabled="!canImport || importing"
      :loading="importing"
      @click="importUnits"
    >
      {{ $t('gm.npcTextImport.add', { count: total }) }}
    </cc-button>
  </v-container>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { CompendiumStore, NpcStore } from '@/stores'
  import { Unit, UnitData } from '@/classes/npc/unit/Unit'
  import { NpcTemplate } from '@/classes/npc/template/NpcTemplate'
  import { NpcFeature } from '@/classes/npc/feature/NpcFeature'
  import { NpcTrait } from '@/classes/npc/feature/NpcItem/NpcTrait'
  import {
    findSimilarNpcName,
    matchNpcNames,
    parseNpcText,
    parseNpcAccuracy,
  } from '@/util/npcTextImport'

  const emit = defineEmits<{ imported: [] }>()
  const { t } = useI18n()
  const text = ref('')
  const tier = ref(1)
  const pcs = ref(3)
  const folder = ref('')
  const importing = ref(false)
  const compendium = CompendiumStore()
  const rows = computed(() =>
    parseNpcText(
      text.value,
      pcs.value,
      compendium.NpcTemplates.flatMap(x => [x.Data.name, x.Name])
    ).map(entry => {
      // errors skip the whole line; warnings import the NPC without the unresolved part
      const errors: string[] = []
      const warnings: string[] = []
      function resolve<T>(
        name: string,
        items: T[],
        names: (item: T) => string[],
        problems: string[]
      ): T | undefined {
        const matches = matchNpcNames(name, items, names)
        if (matches.length === 1) return matches[0]
        const similar = matches.length ? undefined : findSimilarNpcName(name, items, names)
        if (similar)
          warnings.push(t('gm.npcTextImport.similar', { name, match: names(similar)[0] }))
        else
          problems.push(
            t(matches.length ? 'gm.npcTextImport.ambiguous' : 'gm.npcTextImport.unknown', { name })
          )
        return similar
      }
      if (entry.error)
        errors.push(
          t(entry.error === 'target' ? 'gm.npcTextImport.target' : 'gm.npcTextImport.invalid')
        )
      const npcClass = entry.error
        ? undefined
        : resolve(entry.className, compendium.NpcClasses, x => [x.Name, x.Data.name], errors)
      const templates = (npcClass ? entry.templates : [])
        .flatMap(name => {
          const template = resolve(
            name,
            compendium.NpcTemplates,
            x => [x.Name, x.Data.name],
            warnings
          )
          return template ? [template] : []
        })
        .filter((x, i, all) => all.findIndex(y => y.ID === x.ID) === i) as NpcTemplate[]
      const available = [
        ...(npcClass?.BaseFeatures || []),
        ...(npcClass?.OptionalFeatures || []),
        ...templates.flatMap(x => [...x.BaseFeatures, ...x.OptionalFeatures]),
      ]
      const features = (npcClass ? entry.features : []).flatMap(name => {
        const bonus = parseNpcAccuracy(name)
        if (bonus)
          return [
            new NpcTrait({
              id: `import_accuracy_${bonus.stat}_${bonus.accuracy}`,
              name,
              description: name,
              effect: name,
              origin: 'Text import',
              type: 'Trait',
              tags: [],
              hide_active: false,
              bonuses: [{ id: bonus.stat, val: 0, accuracy: bonus.accuracy }],
            }),
          ]
        const feature = resolve(
          name,
          available.filter((x, i, all) => all.findIndex(y => y.ID === x.ID) === i),
          x => [x.Name, x.ItemData.name],
          warnings
        )
        return feature ? [feature] : []
      }) as NpcFeature[]
      return { entry, npcClass, templates, features, errors, warnings }
    })
  )
  // one roster entry per distinct build; repeated lines only add to its quantity
  const importable = computed(() => {
    const ids = (items: { ID: string }[]) => [...new Set(items.map(x => x.ID))].sort()
    const builds = new Map<string, (typeof rows.value)[number] & { count: number }>()
    for (const row of rows.value) {
      if (row.errors.length) continue
      const key = JSON.stringify([row.npcClass!.ID, ids(row.templates), ids(row.features)])
      const build = builds.get(key)
      if (build) build.count += row.entry.count
      else builds.set(key, { ...row, count: row.entry.count })
    }
    return [...builds.values()]
  })
  const hasProblems = computed(() =>
    rows.value.some(row => row.errors.length || row.warnings.length)
  )
  const total = computed(() => importable.value.length)
  const canImport = computed(() => total.value > 0 && total.value <= 200)

  async function importUnits() {
    if (!canImport.value || importing.value) return
    importing.value = true
    try {
      for (const row of importable.value) {
        // Build without saving until all class, template and feature choices are applied.
        const data = new UnitData()
        data.is_instance = true
        const unit = new Unit(data)
        unit.FolderController.Folder = folder.value.trim()
        unit.NpcClassController.SetClass(row.npcClass!, tier.value)
        row.templates.forEach(template => unit.NpcTemplateController.AddTemplate(template))
        row.features.forEach(feature => {
          if (!unit.NpcFeatureController.Features.some(x => x.ID === feature.ID))
            unit.NpcFeatureController.AddFeature(feature)
        })
        if (row.count > 1) unit.Name = `${unit.DefaultName} x${row.count}`
        const copy = unit.CreateInstance<UnitData>()
        copy.is_instance = false
        copy.instanceId = ''
        copy.originId = ''
        await NpcStore().AddNpc(Unit.Deserialize(copy))
      }
      text.value = ''
      emit('imported')
    } finally {
      importing.value = false
    }
  }
</script>
