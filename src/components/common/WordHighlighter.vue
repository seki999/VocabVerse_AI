<script setup lang="ts">
import { computed } from 'vue'
import type { TargetWord } from '@/types'
import { tokenizeTextWithTargetWords } from '@/utils/coverage'

const props = withDefaults(
  defineProps<{
    text: string
    targetWords: TargetWord[]
    highlight?: boolean
  }>(),
  {
    highlight: true
  }
)

const emit = defineEmits<{
  selectWord: [payload: { wordId: string; surfaceForm: string }]
}>()

const tokens = computed(() => {
  if (!props.highlight || !props.targetWords.length) {
    return [{ text: props.text }]
  }
  return tokenizeTextWithTargetWords(props.text, props.targetWords)
})
</script>

<template>
  <span>
    <template v-for="(token, idx) in tokens" :key="idx">
      <button
        v-if="token.wordId"
        type="button"
        class="inline px-1 py-0.5 mx-0.5 rounded font-semibold bg-indigo-500/15 text-indigo-700 dark:bg-indigo-400/20 dark:text-indigo-200 hover:bg-indigo-500/30 dark:hover:bg-indigo-400/35 underline decoration-indigo-400/60 decoration-dotted underline-offset-4 transition-colors"
        @click.stop="emit('selectWord', { wordId: token.wordId!, surfaceForm: token.matchedForm || token.text })"
      >
        {{ token.text }}
      </button>
      <template v-else>{{ token.text }}</template>
    </template>
  </span>
</template>
