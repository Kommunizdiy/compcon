<template>
  <v-container>
    <p class="mb-4">{{ $t('gm.npcTextImport.help') }}</p>
    <v-select
      v-model="tier"
      :items="[1, 2, 3]"
      :label="$t('gm.npcTextImport.tier')"
      :disabled="importing"
    />
    <v-select
      v-model="pcs"
      :items="[1, 2, 3, 4, 5, 6, 7, 8]"
      :label="$t('gm.npcTextImport.pcs')"
      :disabled="importing"
    />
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
        v-for="row in rows"
        :key="row.entry.line"
      >
        <v-list-item-title>{{ row.entry.text }}</v-list-item-title>
        <v-list-item-subtitle :class="row.errors.length ? 'text-error' : ''">
          {{
            row.errors.length
              ? row.errors.join('; ')
              : `${row.entry.count} × ${row.npcClass?.Name}${row.templates.length ? ' · ' + row.templates.map(x => x.Name).join(', ') : ''}${row.features.length ? ' (' + row.features.map(x => x.Name).join(', ') + ')' : ''}`
          }}
        </v-list-item-subtitle>
      </v-list-item>
    </v-list>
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
  import { matchNpcNames, parseNpcText, parseNpcAccuracy } from '@/util/npcTextImport'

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
      const errors: string[] = []
      function resolve<T>(name: string, items: T[], names: (item: T) => string[]): T | undefined {
        const matches = matchNpcNames(name, items, names)
        if (matches.length !== 1)
          errors.push(
            t(matches.length ? 'gm.npcTextImport.ambiguous' : 'gm.npcTextImport.unknown', { name })
          )
        return matches.length === 1 ? matches[0] : undefined
      }
      if (entry.error)
        errors.push(
          t(entry.error === 'target' ? 'gm.npcTextImport.target' : 'gm.npcTextImport.invalid')
        )
      const npcClass = entry.error
        ? undefined
        : resolve(entry.className, compendium.NpcClasses, x => [x.Name, x.Data.name])
      const templates = entry.templates
        .flatMap(name => {
          const template = resolve(name, compendium.NpcTemplates, x => [x.Name, x.Data.name])
          return template ? [template] : []
        })
        .filter((x, i, all) => all.findIndex(y => y.ID === x.ID) === i) as NpcTemplate[]
      const available = [
        ...(npcClass?.BaseFeatures || []),
        ...(npcClass?.OptionalFeatures || []),
        ...templates.flatMap(x => [...x.BaseFeatures, ...x.OptionalFeatures]),
      ]
      const features = entry.features.flatMap(name => {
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
          x => [x.Name, x.ItemData.name]
        )
        return feature ? [feature] : []
      }) as NpcFeature[]
      return { entry, npcClass, templates, features, errors }
    })
  )
  const total = computed(() => rows.value.reduce((sum, row) => sum + row.entry.count, 0))
  const canImport = computed(
    () => rows.value.length > 0 && total.value <= 200 && rows.value.every(row => !row.errors.length)
  )

  async function importUnits() {
    if (!canImport.value || importing.value) return
    importing.value = true
    try {
      for (const row of rows.value) {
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
        for (let i = 0; i < row.entry.count; i++) {
          const copy = unit.CreateInstance<UnitData>()
          copy.is_instance = false
          copy.instanceId = ''
          copy.originId = ''
          await NpcStore().AddNpc(Unit.Deserialize(copy))
        }
      }
      text.value = ''
      emit('imported')
    } finally {
      importing.value = false
    }
  }
</script>
