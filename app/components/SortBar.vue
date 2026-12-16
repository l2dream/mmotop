<script setup lang="ts">
import type { SectionId } from '~/data/sections'
import { SECTION_SORTS, runsUp, type SortChoice, type SortKey } from '~/data/sorting'

/**
 * The orders a section page offers, behind one button at the right of the
 * panel's head (16 December 2026; before, a row of buttons under the head).
 * The button is a round one like Shuffle, with the sliders YouTube puts on
 * its comments' order. It opens the site's own list (PickField): a sheet on
 * a phone, a panel on a computer. The chosen order is ticked and carries an
 * arrow for its direction; choosing it again turns the order around (not the
 * random one, which has Shuffle).
 */
const props = defineProps<{ section: SectionId, choice: SortChoice }>()
const emit = defineEmits<{ pick: [key: SortKey] }>()

const { t } = useI18n()
const up = computed(() => runsUp(props.section, props.choice))
const options = computed(() => SECTION_SORTS[props.section].map((key) => ({
  value: key,
  label: key === props.choice.key && key !== 'random' ? `${t(`sort.${key}`)} ${up.value ? '↑' : '↓'}` : t(`sort.${key}`)
})))
const buttonLabel = computed(() => props.choice.key === 'random'
  ? `${t('sort.label')}: ${t('sort.random')}`
  : `${t('sort.label')}: ${t(`sort.${props.choice.key}`)}, ${t(up.value ? 'sort.asc' : 'sort.desc')}`)
</script>

<template>
  <PickField
    :model-value="choice.key"
    variant="bare"
    searchless
    button-class="shuffle-button sort-button"
    :button-label="buttonLabel"
    :title="$t('sort.label')"
    :options="options"
    @update:model-value="emit('pick', $event as SortKey)"
  >
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
      <circle cx="16" cy="7" r="2" />
      <circle cx="10" cy="17" r="2" />
    </svg>
  </PickField>
</template>
