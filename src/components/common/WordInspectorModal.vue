<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { BookmarkPlus, Check, Volume2, X } from 'lucide-vue-next'
import type { Course, MasteryStatus, Scene, TargetWord } from '@/types'
import { useSettingsStore } from '@/stores/settings'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useCoursesStore } from '@/stores/courses'
import { audioEngine } from '@/services/audioEngine'
import { useToastStore } from '@/stores/toast'
import WordModelDemo from '@/components/common/WordModelDemo.vue'

const props = defineProps<{
  open: boolean
  word: TargetWord | null
  surfaceForm?: string
  course?: Course | null
  currentScene?: Scene | null
}>()

const emit = defineEmits<{
  close: []
}>()

const settingsStore = useSettingsStore()
const vocabStore = useVocabularyStore()
const coursesStore = useCoursesStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)

const vocabRecord = computed(() =>
  props.word ? vocabStore.getByLemma(props.word.lemma) : undefined
)

const currentSceneExamples = computed(() => {
  if (!props.word || !props.currentScene) return []
  return props.currentScene.segments
    .filter(
      (s) =>
        s.targetWordIds.includes(props.word!.id) ||
        s.textEn.toLowerCase().includes(props.word!.lemma.toLowerCase())
    )
    .slice(0, 3)
})

const otherSceneExamples = computed(() => {
  if (!props.word) return []
  const allCourses = coursesStore.coursesList.map((r) => r.course)
  const excludeKey =
    props.course && props.currentScene
      ? `${props.course.courseId}::${props.currentScene.id}`
      : undefined
  return vocabStore.findExamplesAcrossCourses(props.word.lemma, allCourses, excludeKey).slice(0, 5)
})

const masteryOptions: MasteryStatus[] = [
  'unlearned',
  'learning',
  'unfamiliar',
  'familiar',
  'mastered'
]

async function pronounce() {
  if (!props.word) return
  const res = await audioEngine.speakQuick(
    props.word.lemma,
    settingsStore.settings.preferredAccent,
    settingsStore.settings.defaultPlaybackRate,
    settingsStore.settings.defaultVolume,
    settingsStore.settings.preferredEnglishVoiceUri
  )
  if (!res.started && res.warning) {
    toast.warning(res.warning)
  }
}

async function handleToggleReview() {
  if (!props.word) return
  await vocabStore.toggleReviewQueue(props.word.lemma)
  const inQueue = vocabStore.getByLemma(props.word.lemma)?.inReviewQueue
  toast.success(
    inQueue
      ? settingsStore.settings.locale === 'zh'
        ? `已将 "${props.word.lemma}" 加入复习列表`
        : `Added "${props.word.lemma}" to review queue`
      : settingsStore.settings.locale === 'zh'
        ? `已移出复习列表`
        : `Removed from review queue`
  )
}

async function handleMasteryChange(status: MasteryStatus) {
  if (!props.word) return
  await vocabStore.setManualMastery(props.word.lemma, status)
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open) emit('close')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open && word"
      class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      @click.self="emit('close')"
    >
      <div
        class="w-full max-w-6xl max-h-full overscroll-contain overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl p-4 sm:p-8 flex flex-col gap-6"
      >
        <!-- Header -->
        <div class="flex items-start justify-between gap-3">
          <div>
            <div class="flex items-center gap-2.5 flex-wrap">
              <h2 class="text-3xl sm:text-4xl font-bold text-slate-900 dark:text-white">{{ word.lemma }}</h2>
              <span class="text-base sm:text-xl font-mono text-indigo-600 dark:text-indigo-400">
                {{ word.phonetic }}
              </span>
              <span
                class="px-2 py-0.5 text-sm sm:text-base font-semibold rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              >
                {{ word.partOfSpeech }}
              </span>
            </div>
            <div
              v-if="surfaceForm && surfaceForm.toLowerCase() !== word.lemma.toLowerCase()"
              class="mt-1 text-sm sm:text-base text-slate-500 dark:text-slate-400"
            >
              {{ t.wordModal.currentForm }}:
              <span class="font-semibold text-amber-600 dark:text-amber-400">{{ surfaceForm }}</span>
            </div>
          </div>

          <button
            type="button"
            class="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close word details"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <!-- Quick Actions -->
        <div class="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-base sm:text-lg font-medium transition-colors"
            @click="pronounce"
          >
            <Volume2 class="w-4 h-4" />
            {{ t.wordModal.pronounce }}
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border text-base sm:text-lg font-medium transition-colors"
            :class="
              vocabRecord?.inReviewQueue
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : 'border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            "
            @click="handleToggleReview"
          >
            <Check v-if="vocabRecord?.inReviewQueue" class="w-4 h-4" />
            <BookmarkPlus v-else class="w-4 h-4" />
            {{ vocabRecord?.inReviewQueue ? t.wordModal.inReview : t.wordModal.addToReview }}
          </button>
        </div>

        <WordModelDemo :key="word.lemma" :lemma="word.lemma" :is-zh="settingsStore.settings.locale === 'zh'" />

        <!-- Meanings & Definition -->
        <section class="space-y-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/50">
          <div>
            <h3 class="text-sm sm:text-base font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {{ t.wordModal.meaningZh }}
            </h3>
            <ul class="mt-1.5 space-y-1">
              <li v-for="(m, idx) in word.meanings" :key="idx" class="text-base sm:text-lg text-slate-800 dark:text-slate-100">
                <span v-if="m.partOfSpeech" class="text-sm sm:text-base text-indigo-600 dark:text-indigo-400 mr-1.5 font-medium">
                  {{ m.partOfSpeech }}
                </span>
                <span>{{ m.zh }}</span>
                <span v-if="m.contextHint" class="text-sm sm:text-base text-slate-500 ml-1">({{ m.contextHint }})</span>
              </li>
            </ul>
          </div>

          <div class="pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
            <h3 class="text-sm sm:text-base font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {{ t.wordModal.definitionEn }}
            </h3>
            <p class="mt-1 text-base sm:text-lg text-slate-700 dark:text-slate-300 leading-relaxed">
              {{ word.definitionEn }}
            </p>
          </div>

          <div v-if="word.forms.length" class="pt-2 border-t border-slate-200/70 dark:border-slate-700/60">
            <div class="flex flex-wrap gap-1.5">
              <span
                v-for="f in word.forms"
                :key="f"
                class="px-2 py-0.5 text-sm sm:text-base rounded-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
              >
                {{ f }}
              </span>
            </div>
          </div>
        </section>

        <!-- Collocations -->
        <section v-if="word.collocations.length" class="space-y-2">
          <h3 class="text-sm sm:text-base font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {{ t.wordModal.collocations }}
          </h3>
          <div class="grid grid-cols-1 gap-1.5">
            <div
              v-for="(col, idx) in word.collocations"
              :key="idx"
              class="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800/50 text-sm"
            >
              <span class="font-medium text-slate-800 dark:text-slate-100">{{ col.en }}</span>
              <span v-if="col.zh" class="text-sm sm:text-base text-slate-500 dark:text-slate-400">{{ col.zh }}</span>
            </div>
          </div>
        </section>

        <!-- Mastery selector & stats -->
        <section v-if="vocabRecord" class="space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-sm sm:text-base font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              {{ t.wordModal.mastery }}
            </h3>
            <span class="text-sm sm:text-base text-slate-500 dark:text-slate-400">
              Exposure: {{ vocabRecord.exposureCount }} · Recall: {{ vocabRecord.activeRecallCount }} · ✓{{ vocabRecord.quizCorrectCount }}/✗{{ vocabRecord.quizWrongCount }}
            </span>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <button
              v-for="status in masteryOptions"
              :key="status"
              type="button"
              class="px-2 py-1.5 rounded-lg text-sm sm:text-base font-medium border transition-colors"
              :class="
                vocabRecord.masteryStatus === status
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              "
              @click="handleMasteryChange(status)"
            >
              {{ t.mastery[status] }}
            </button>
          </div>
        </section>

        <!-- Current Scene Examples -->
        <section v-if="currentSceneExamples.length" class="space-y-2">
          <h3 class="text-sm sm:text-base font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {{ t.wordModal.currentSceneExamples }}
          </h3>
          <div class="space-y-2">
            <div
              v-for="seg in currentSceneExamples"
              :key="seg.id"
              class="p-3 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/60 dark:border-indigo-800/50 space-y-1"
            >
              <p class="text-base sm:text-lg text-slate-900 dark:text-slate-100 leading-relaxed">{{ seg.textEn }}</p>
              <p class="text-sm sm:text-base text-slate-600 dark:text-slate-400">{{ seg.textZh }}</p>
            </div>
          </div>
        </section>

        <!-- Other Scene Examples -->
        <section v-if="otherSceneExamples.length" class="space-y-2">
          <h3 class="text-sm sm:text-base font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {{ t.wordModal.otherSceneExamples }}
          </h3>
          <div class="space-y-2">
            <div
              v-for="(ex, idx) in otherSceneExamples"
              :key="idx"
              class="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/50 space-y-1"
            >
              <div class="text-sm sm:text-base font-medium text-indigo-600 dark:text-indigo-400">
                {{ ex.sceneTitle }}
              </div>
              <p class="text-base sm:text-lg text-slate-800 dark:text-slate-200">{{ ex.exampleEn }}</p>
              <p v-if="ex.exampleZh" class="text-sm sm:text-base text-slate-500 dark:text-slate-400">{{ ex.exampleZh }}</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  </Teleport>
</template>
