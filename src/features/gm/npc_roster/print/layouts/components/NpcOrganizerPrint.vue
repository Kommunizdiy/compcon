<template>
  <v-chip
    v-if="has(options.include, 'folder') && npc.FolderController.Folder"
    label
    size="small"
    variant="outlined"
    prepend-icon="mdi-folder-outline"
    class="mx-1"
  >
    {{ npc.FolderController.Folder }}
  </v-chip>
  <template v-if="has(options.include, 'labels')">
    <v-chip
      v-for="(l, index) in npc.NarrativeController.Labels"
      :key="`label-${index}`"
      label
      size="small"
      variant="outlined"
      prepend-icon="mdi-label-outline"
      class="mx-1"
    >
      {{ l.value ? `${l.title}: ${l.value}` : l.title }}
    </v-chip>
  </template>
</template>

<script setup lang="ts">
  import { has } from '@/ui/print/options'
  import type { GmPrintOptions } from '@/ui/print/types'
  import type { FolderController } from '@/classes/components/folder/FolderController'
  import type { NarrativeController } from '@/classes/narrative/NarrativeController'

  defineOptions({ name: 'NpcOrganizerPrint' })

  defineProps<{
    npc: { FolderController: FolderController; NarrativeController: NarrativeController }
    options: GmPrintOptions
  }>()
</script>
