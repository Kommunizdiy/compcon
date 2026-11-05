<template>
  <v-tabs v-model="tab">
    <v-tab value="roster">{{ $t('gm.npcTextImport.roster') }}</v-tab>
    <v-tab value="text">{{ $t('gm.npcTextImport.title') }}</v-tab>
  </v-tabs>
  <combatant-selector-list-view
    v-if="tab === 'roster' && mode === 'list'"
    :encounter="encounter"
    @select="$emit('select', $event)"
  />
  <combatant-text-importer
    v-if="tab === 'text'"
    @select="encounter.AddCombatant($event)"
    @imported="$emit('imported')"
  />
</template>

<script setup lang="ts">
  import { ref } from 'vue'
  import CombatantTextImporter from './CombatantTextImporter.vue'
  import CombatantSelectorListView from './views/CombatantSelectorListView.vue'
  const tab = ref('roster')

  withDefaults(
    defineProps<{
      mode?: string
      encounter: Record<string, any>
    }>(),
    { mode: 'list' }
  )
  defineEmits<{ select: [value: any]; imported: [] }>()
</script>
