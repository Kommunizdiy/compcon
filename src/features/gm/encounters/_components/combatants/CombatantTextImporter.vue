<template>
  <v-container>
    <p class="mb-4">{{ $t('gm.npcTextImport.help') }}</p>
    <v-select
      v-model="tier"
      :items="[1, 2, 3]"
      :label="$t('gm.npcTextImport.tier')"
    />
    <v-textarea
      v-model="text"
      :label="$t('gm.npcTextImport.text')"
      placeholder="1x PRIEST (Empowered Shield)&#10;+2x ASSAULT Grunts"
      rows="10"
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
      :disabled="!canImport"
      @click="importUnits"
    >
      {{ $t('gm.npcTextImport.add', { count: total }) }}
    </cc-button>
  </v-container>
</template>

<script setup lang="ts">
  import { computed, ref } from 'vue'
  import { useI18n } from 'vue-i18n'
  import { CompendiumStore } from '@/stores'
  import { Unit, UnitData } from '@/classes/npc/unit/Unit'
  import { NpcTemplate } from '@/classes/npc/template/NpcTemplate'
  import { NpcFeature } from '@/classes/npc/feature/NpcFeature'
  import { matchNpcNames, parseNpcText } from '@/util/npcTextImport'

  const emit = defineEmits<{ select: [value: Unit]; imported: [] }>()
  const { t } = useI18n()
  const text = ref('')
  const tier = ref(1)
  const compendium = CompendiumStore()
  const rows = computed(() =>
    parseNpcText(text.value).map(entry => {
      const errors: string[] = []
      function resolve<T>(name: string, items: T[], names: (item: T) => string[]): T | undefined {
        const matches = matchNpcNames(name, items, names)
        if (matches.length !== 1)
          errors.push(
            t(matches.length ? 'gm.npcTextImport.ambiguous' : 'gm.npcTextImport.unknown', { name })
          )
        return matches.length === 1 ? matches[0] : undefined
      }
      if (entry.error) errors.push(t('gm.npcTextImport.invalid'))
      const npcClass = entry.error
        ? undefined
        : resolve(entry.className, compendium.NpcClasses, x => [x.Name, x.Data.name])
      const templates = entry.templates.flatMap(name => {
        const template = resolve(name, compendium.NpcTemplates, x => [x.Name, x.Data.name])
        return template ? [template] : []
      }) as NpcTemplate[]
      const available = [
        ...(npcClass?.BaseFeatures || []),
        ...(npcClass?.OptionalFeatures || []),
        ...templates.flatMap(x => [...x.BaseFeatures, ...x.OptionalFeatures]),
      ]
      const features = entry.features.flatMap(name => {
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

  function importUnits() {
    if (!canImport.value) return
    for (const row of rows.value) {
      // Temporary units must never be persisted as roster items.
      const data = new UnitData()
      data.is_instance = true
      const unit = new Unit(data)
      unit.NpcClassController.SetClass(row.npcClass!, tier.value)
      row.templates.forEach(template => unit.NpcTemplateController.AddTemplate(template))
      row.features.forEach(feature => {
        if (!unit.NpcFeatureController.Features.some(x => x.ID === feature.ID))
          unit.NpcFeatureController.AddFeature(feature)
      })
      for (let i = 0; i < row.entry.count; i++) emit('select', unit)
    }
    text.value = ''
    emit('imported')
  }
</script>
