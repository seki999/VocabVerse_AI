<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import {
  Bookmark,
  Brain,
  CheckCircle2,
  Eye,
  RotateCcw,
  Search,
  Trash2,
  Volume2,
  XCircle
} from 'lucide-vue-next'
import type { GlobalVocabularyRecord, MasteryStatus, RecallMode, RecallQuality } from '@/types'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useCoursesStore } from '@/stores/courses'
import { useLearningStore } from '@/stores/learning'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'
import { audioEngine } from '@/services/audioEngine'
import { formatShortDate } from '@/utils/format'
import { isWordDueForReview } from '@/utils/srs'
import MediaImage from '@/components/common/MediaImage.vue'

const route = useRoute()
const vocabStore = useVocabularyStore()
const coursesStore = useCoursesStore()
const learningStore = useLearningStore()
const settingsStore = useSettingsStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const activeTab = ref<'bank' | 'review' | 'saved'>(
  route.query.tab === 'review' ? 'review' : route.query.tab === 'saved' ? 'saved' : 'bank'
)

// Bank filters
const search = ref('')
const masteryFilter = ref<MasteryStatus | 'all'>('all')
const dueOnly = ref(false)

const filteredWords = computed(() => {
  const q = search.value.trim().toLowerCase()
  const now = new Date()
  return vocabStore.allWords.filter((w) => {
    if (masteryFilter.value !== 'all' && w.masteryStatus !== masteryFilter.value) return false
    if (dueOnly.value && !isWordDueForReview(w, now)) return false
    if (!q) return true
    return (
      w.lemma.toLowerCase().includes(q) ||
      w.meanings.some((m) => m.zh.toLowerCase().includes(q)) ||
      w.definitionEn.toLowerCase().includes(q)
    )
  })
})

// Active Recall Session state
const recallMode = ref<RecallMode>('zh-to-en')
const reviewQueue = ref<GlobalVocabularyRecord[]>([])
const reviewIndex = ref(0)
const revealed = ref(false)
const userInput = ref('')
const selectedChoice = ref<string | null>(null)
const inputCheckResult = ref<'idle' | 'correct' | 'wrong'>('idle')
const sessionCompletedCount = ref(0)

const recallModes: Array<{ id: RecallMode; zh: string; en: string }> = [
  { id: 'image-to-word', zh: '看图回忆', en: 'Image → Word' },
  { id: 'zh-to-en', zh: '看中文回忆英文', en: 'ZH → EN' },
  { id: 'en-to-zh', zh: '看英文回忆中文', en: 'EN → ZH' },
  { id: 'audio-to-word', zh: '听语音回忆', en: 'Audio → Word' },
  { id: 'spelling', zh: '拼写测试', en: 'Spelling' },
  { id: 'cloze', zh: '例句填空', en: 'Cloze Blank' },
  { id: 'context-choice', zh: '语境选择', en: 'Context Choice' }
]

const currentReviewWord = computed(() => reviewQueue.value[reviewIndex.value] || null)

const currentWordExample = computed(() => {
  if (!currentReviewWord.value) return null
  const allCourses = coursesStore.coursesList.map((r) => r.course)
  const examples = vocabStore.findExamplesAcrossCourses(currentReviewWord.value.lemma, allCourses)
  return examples[0] || null
})

const currentWordCourseRecord = computed(() => {
  const w = currentReviewWord.value
  if (!w) return null
  const cid = w.imageCourseId || w.courseIds[0]
  return cid ? coursesStore.getCourseRecord(cid) || null : null
})

const currentWordVisual = computed(() => {
  const w = currentReviewWord.value
  if (!w) return null
  if (w.imageSrc) return w.imageSrc
  // Fallback: find cover/segment image from an example scene
  const ex = currentWordExample.value
  if (ex) {
    const rec = coursesStore.getCourseRecord(ex.courseId)
    const scene = rec?.course.scenes.find((s) => s.id === ex.sceneId)
    const seg = scene?.segments.find((sg) => sg.id === ex.segmentId)
    return seg?.image || scene?.coverImage || rec?.course.coverImage || null
  }
  return null
})

const clozeSentence = computed(() => {
  const w = currentReviewWord.value
  const ex = currentWordExample.value
  if (!w || !ex?.exampleEn) {
    return w ? `We need to ______ (${w.meanings[0]?.zh || w.definitionEn}).` : ''
  }
  const forms = [...(w.forms || []), w.lemma].sort((a, b) => b.length - a.length)
  let masked = ex.exampleEn
  for (const f of forms) {
    const escaped = f.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?<![A-Za-z0-9])${escaped}(?![A-Za-z0-9])`, 'gi')
    if (re.test(masked)) {
      masked = masked.replace(re, '________')
      break
    }
  }
  return masked
})

const contextChoices = computed(() => {
  const target = currentReviewWord.value
  if (!target) return []
  const distractors = vocabStore.allWords
    .filter((w) => w.lemmaKey !== target.lemmaKey)
    .sort((a, b) => ((a.lemma.length * 7 + a.lemma.charCodeAt(0)) % 13) - ((b.lemma.length * 7 + b.lemma.charCodeAt(0)) % 13))
    .slice(0, 3)

  return [target, ...distractors].sort((a, b) => a.lemma.localeCompare(b.lemma))
})

function startReviewSession(useAllWords = false) {
  const pool = useAllWords
    ? [...vocabStore.allWords]
    : vocabStore.dueWords.length > 0
      ? [...vocabStore.dueWords]
      : [...vocabStore.unmasteredWords]

  reviewQueue.value = pool.slice(0, 30)
  reviewIndex.value = 0
  revealed.value = false
  userInput.value = ''
  selectedChoice.value = null
  inputCheckResult.value = 'idle'
  sessionCompletedCount.value = 0
}

function checkTextAnswer() {
  const w = currentReviewWord.value
  if (!w) return
  const clean = userInput.value.trim().toLowerCase()
  const accepted = [w.lemma, ...(w.forms || [])].map((x) => x.trim().toLowerCase())
  inputCheckResult.value = accepted.includes(clean) ? 'correct' : 'wrong'
  revealed.value = true
}

function pickContextChoice(lemmaKey: string) {
  if (!currentReviewWord.value || revealed.value) return
  selectedChoice.value = lemmaKey
  inputCheckResult.value = lemmaKey === currentReviewWord.value.lemmaKey ? 'correct' : 'wrong'
  revealed.value = true
}

async function rateCurrentWord(quality: RecallQuality) {
  const w = currentReviewWord.value
  if (!w) return
  await vocabStore.recordActiveRecall(w.lemma, quality, settingsStore.settings.srsIntervalsDays)
  await learningStore.logDailyActivity({ studySeconds: 12, reviewsCompleted: 1 })
  sessionCompletedCount.value++

  if (reviewIndex.value + 1 < reviewQueue.value.length) {
    reviewIndex.value++
    revealed.value = false
    userInput.value = ''
    selectedChoice.value = null
    inputCheckResult.value = 'idle'
  } else {
    reviewQueue.value = []
    toast.success(
      isZh.value
        ? `本轮复习完成！共复习 ${sessionCompletedCount.value} 个单词`
        : `Review session complete! Reviewed ${sessionCompletedCount.value} word(s)`
    )
  }
}

async function pronounce(text: string) {
  const res = await audioEngine.speakQuick(
    text,
    settingsStore.settings.preferredAccent,
    settingsStore.settings.defaultPlaybackRate,
    settingsStore.settings.defaultVolume,
    settingsStore.settings.preferredEnglishVoiceUri
  )
  if (!res.started && res.warning) {
    toast.warning(res.warning)
  }
}

async function removeSavedSentence(id: string) {
  const s = learningStore.savedSentences[id]
  if (!s) return
  await learningStore.toggleSavedSentence(s)
}

watch(activeTab, (tab) => {
  if (tab === 'review' && reviewQueue.value.length === 0 && vocabStore.allWords.length > 0) {
    startReviewSession(vocabStore.dueWords.length === 0)
  }
})
</script>

<template>
  <div class="space-y-6">
    <!-- Header & Tabs -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-900 dark:text-white">{{ t.vocabulary.title }}</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">
          {{
            isZh
              ? `全局词库共 ${vocabStore.allWords.length} 词 · 已掌握 ${vocabStore.masteredCount} 词 · 今日待复习 ${vocabStore.dueWords.length} 词`
              : `${vocabStore.allWords.length} total words · ${vocabStore.masteredCount} mastered · ${vocabStore.dueWords.length} due today`
          }}
        </p>
      </div>

      <div class="flex items-center gap-1.5 p-1 rounded-xl bg-slate-200/70 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <button
          type="button"
          class="px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
          :class="activeTab === 'bank' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs' : 'text-slate-600 dark:text-slate-400'"
          @click="activeTab = 'bank'"
        >
          {{ t.vocabulary.bankTab }} ({{ vocabStore.allWords.length }})
        </button>
        <button
          type="button"
          class="px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
          :class="activeTab === 'review' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs' : 'text-slate-600 dark:text-slate-400'"
          @click="activeTab = 'review'"
        >
          {{ t.vocabulary.reviewTab }} ({{ vocabStore.dueWords.length }})
        </button>
        <button
          type="button"
          class="px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors"
          :class="activeTab === 'saved' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-400 shadow-xs' : 'text-slate-600 dark:text-slate-400'"
          @click="activeTab = 'saved'"
        >
          {{ t.vocabulary.savedTab }} ({{ learningStore.savedSentenceList.length }})
        </button>
      </div>
    </div>

    <!-- TAB 1: GLOBAL WORD BANK -->
    <section v-if="activeTab === 'bank'" class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <div class="relative flex-1 min-w-[220px]">
          <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            v-model="search"
            type="text"
            :placeholder="isZh ? '搜索单词或释义...' : 'Search word or meaning...'"
            class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <select
          v-model="masteryFilter"
          class="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm"
        >
          <option value="all">{{ t.vocabulary.allMastery }}</option>
          <option value="unlearned">{{ t.mastery.unlearned }}</option>
          <option value="learning">{{ t.mastery.learning }}</option>
          <option value="unfamiliar">{{ t.mastery.unfamiliar }}</option>
          <option value="familiar">{{ t.mastery.familiar }}</option>
          <option value="mastered">{{ t.mastery.mastered }}</option>
        </select>

        <label class="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm cursor-pointer">
          <input v-model="dueOnly" type="checkbox" class="accent-indigo-600 rounded" />
          <span>{{ t.vocabulary.dueOnly }}</span>
        </label>
      </div>

      <div class="overflow-x-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <table class="w-full text-left text-sm">
          <thead>
            <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80 text-xs text-slate-500">
              <th class="px-4 py-3 font-semibold">{{ isZh ? '单词' : 'Word' }}</th>
              <th class="px-4 py-3 font-semibold">{{ isZh ? '释义' : 'Meaning' }}</th>
              <th class="px-4 py-3 font-semibold">{{ isZh ? '跨课程/场景' : 'Courses / Scenes' }}</th>
              <th class="px-4 py-3 font-semibold">{{ isZh ? '接触 / 回忆 / 测验' : 'Exposure / Recall / Quiz' }}</th>
              <th class="px-4 py-3 font-semibold">{{ isZh ? '下次复习' : 'Next Review' }}</th>
              <th class="px-4 py-3 font-semibold">{{ isZh ? '掌握状态' : 'Mastery' }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
            <tr
              v-for="w in filteredWords"
              :key="w.lemmaKey"
              class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
            >
              <td class="px-4 py-3">
                <div class="flex items-center gap-2">
                  <button
                    type="button"
                    class="p-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white transition-colors"
                    :aria-label="`Pronounce ${w.lemma}`"
                    @click="pronounce(w.lemma)"
                  >
                    <Volume2 class="w-3.5 h-3.5" />
                  </button>
                  <div>
                    <div class="font-bold text-slate-900 dark:text-white">{{ w.lemma }}</div>
                    <div class="text-xs font-mono text-indigo-600 dark:text-indigo-400">
                      {{ w.phonetic }} · {{ w.partOfSpeech }}
                    </div>
                  </div>
                </div>
              </td>
              <td class="px-4 py-3 max-w-xs">
                <div class="text-slate-800 dark:text-slate-200 text-xs sm:text-sm">
                  {{ w.meanings.map((m) => m.zh).join('；') }}
                </div>
                <div class="text-xs text-slate-400 line-clamp-1 mt-0.5">{{ w.definitionEn }}</div>
              </td>
              <td class="px-4 py-3 text-xs text-slate-500">
                {{ w.courseIds.length }} {{ isZh ? '课' : 'courses' }} · {{ w.sceneKeys.length }} {{ isZh ? '场景' : 'scenes' }}
              </td>
              <td class="px-4 py-3 text-xs text-slate-500">
                {{ w.exposureCount }} / {{ w.activeRecallCount }} /
                <span class="text-emerald-600 dark:text-emerald-400">✓{{ w.quizCorrectCount }}</span>
                <span class="text-rose-500 ml-1">✗{{ w.quizWrongCount }}</span>
              </td>
              <td class="px-4 py-3 text-xs text-slate-500">
                {{ formatShortDate(w.nextReviewAt, settingsStore.settings.locale) }}
              </td>
              <td class="px-4 py-3">
                <select
                  :value="w.masteryStatus"
                  class="px-2.5 py-1 rounded-lg text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  @change="vocabStore.setManualMastery(w.lemma, ($event.target as HTMLSelectElement).value as MasteryStatus)"
                >
                  <option value="unlearned">{{ t.mastery.unlearned }}</option>
                  <option value="learning">{{ t.mastery.learning }}</option>
                  <option value="unfamiliar">{{ t.mastery.unfamiliar }}</option>
                  <option value="familiar">{{ t.mastery.familiar }}</option>
                  <option value="mastered">{{ t.mastery.mastered }}</option>
                </select>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- TAB 2: 7-MODE ACTIVE RECALL & SPACED REPETITION -->
    <section v-else-if="activeTab === 'review'" class="max-w-3xl mx-auto space-y-5">
      <!-- 7 Active Recall Mode Selector -->
      <div class="flex flex-wrap gap-2">
        <button
          v-for="m in recallModes"
          :key="m.id"
          type="button"
          class="px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors"
          :class="
            recallMode === m.id
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          "
          @click="recallMode = m.id; revealed = false; inputCheckResult = 'idle'; selectedChoice = null; userInput = ''"
        >
          {{ isZh ? m.zh : m.en }}
        </button>
      </div>

      <!-- Empty / Start Session Card -->
      <div
        v-if="!currentReviewWord"
        class="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4"
      >
        <Brain class="w-12 h-12 mx-auto text-indigo-500 opacity-80" />
        <p class="text-sm text-slate-600 dark:text-slate-300">{{ t.vocabulary.noDueWords }}</p>
        <div class="flex justify-center gap-3 flex-wrap">
          <button
            v-if="vocabStore.dueWords.length > 0"
            type="button"
            class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
            @click="startReviewSession(false)"
          >
            {{ t.vocabulary.startReview }} ({{ vocabStore.dueWords.length }})
          </button>
          <button
            v-if="vocabStore.allWords.length > 0"
            type="button"
            class="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-semibold"
            @click="startReviewSession(true)"
          >
            <RotateCcw class="w-4 h-4" />
            {{ t.vocabulary.practiceAll }} ({{ vocabStore.allWords.length }})
          </button>
        </div>
      </div>

      <!-- Active Flashcard / Recall Card -->
      <div
        v-else
        class="p-6 sm:p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6"
      >
        <div class="flex items-center justify-between text-xs text-slate-500">
          <span>
            {{ isZh ? `进度 ${reviewIndex + 1} / ${reviewQueue.length}` : `Card ${reviewIndex + 1} / ${reviewQueue.length}` }}
          </span>
          <span class="px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 font-medium">
            {{ t.mastery[currentReviewWord.masteryStatus] }}
          </span>
        </div>

        <!-- Prompt Area per Recall Mode -->
        <div class="space-y-4 text-center py-2">
          <!-- Mode 1: Image -> Word -->
          <template v-if="recallMode === 'image-to-word'">
            <MediaImage
              :asset="currentWordVisual"
              :course-record="currentWordCourseRecord"
              :placeholder-title="currentReviewWord.meanings[0]?.zh"
              aspect-class="aspect-[16/9] max-w-md mx-auto"
            />
            <p class="text-sm text-slate-500">
              {{ isZh ? '根据图片与线索回忆对应的英语单词' : 'Recall the English word from this visual cue' }}
              <span class="ml-1 font-medium text-indigo-600 dark:text-indigo-400">({{ currentReviewWord.partOfSpeech }})</span>
            </p>
          </template>

          <!-- Mode 2: ZH -> EN -->
          <template v-else-if="recallMode === 'zh-to-en'">
            <div class="text-2xl font-bold text-slate-900 dark:text-white">
              {{ currentReviewWord.meanings.map((m) => m.zh).join('；') }}
            </div>
            <p class="text-xs text-slate-500">{{ currentReviewWord.partOfSpeech }} · {{ currentReviewWord.definitionEn }}</p>
          </template>

          <!-- Mode 3: EN -> ZH -->
          <template v-else-if="recallMode === 'en-to-zh'">
            <div class="text-3xl font-bold text-indigo-600 dark:text-indigo-400">
              {{ currentReviewWord.lemma }}
            </div>
            <div class="text-sm font-mono text-slate-500">{{ currentReviewWord.phonetic }} · {{ currentReviewWord.partOfSpeech }}</div>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-medium"
              @click="pronounce(currentReviewWord.lemma)"
            >
              <Volume2 class="w-3.5 h-3.5" />
              {{ t.wordModal.pronounce }}
            </button>
          </template>

          <!-- Mode 4: Audio -> Word -->
          <template v-else-if="recallMode === 'audio-to-word'">
            <button
              type="button"
              class="inline-flex items-center gap-2.5 px-6 py-4 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-lg shadow-indigo-600/25"
              @click="pronounce(currentReviewWord.lemma)"
            >
              <Volume2 class="w-6 h-6" />
              <span>{{ isZh ? '点击播放单词发音' : 'Play Word Pronunciation' }}</span>
            </button>
            <p class="text-xs text-slate-500">
              {{ isZh ? '听完发音后拼出或回忆该单词及其释义' : 'Listen and recall the word and its meaning' }}
            </p>
          </template>

          <!-- Mode 5: Spelling Test -->
          <template v-else-if="recallMode === 'spelling'">
            <div class="text-xl font-bold text-slate-900 dark:text-white">
              {{ currentReviewWord.meanings.map((m) => m.zh).join('；') }}
            </div>
            <p class="text-xs text-slate-500">{{ currentReviewWord.phonetic }} · {{ currentReviewWord.definitionEn }}</p>
            <div class="flex items-center justify-center gap-2 max-w-sm mx-auto pt-2">
              <input
                v-model="userInput"
                type="text"
                :placeholder="isZh ? '输入英文拼写...' : 'Type the spelling...'"
                class="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                @keyup.enter="checkTextAnswer"
              />
              <button
                type="button"
                class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
                @click="checkTextAnswer"
              >
                {{ isZh ? '检查' : 'Check' }}
              </button>
            </div>
          </template>

          <!-- Mode 6: Cloze Blank -->
          <template v-else-if="recallMode === 'cloze'">
            <p class="text-lg font-medium text-slate-900 dark:text-white leading-relaxed">
              {{ clozeSentence }}
            </p>
            <p v-if="currentWordExample?.exampleZh" class="text-xs text-slate-500">
              {{ currentWordExample.exampleZh }}
            </p>
            <div class="flex items-center justify-center gap-2 max-w-sm mx-auto pt-2">
              <input
                v-model="userInput"
                type="text"
                :placeholder="isZh ? '填入缺失的目标词...' : 'Fill in the blank...'"
                class="flex-1 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                @keyup.enter="checkTextAnswer"
              />
              <button
                type="button"
                class="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
                @click="checkTextAnswer"
              >
                {{ isZh ? '检查' : 'Check' }}
              </button>
            </div>
          </template>

          <!-- Mode 7: Context Choice -->
          <template v-else-if="recallMode === 'context-choice'">
            <p class="text-lg font-medium text-slate-900 dark:text-white leading-relaxed">
              {{ clozeSentence }}
            </p>
            <p class="text-xs text-slate-500">{{ currentReviewWord.meanings[0]?.zh }}</p>
            <div class="grid grid-cols-2 gap-2.5 max-w-md mx-auto pt-2">
              <button
                v-for="opt in contextChoices"
                :key="opt.lemmaKey"
                type="button"
                class="p-3 rounded-xl border text-sm font-semibold transition-colors"
                :class="{
                  'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300':
                    revealed && opt.lemmaKey === currentReviewWord.lemmaKey,
                  'border-rose-500 bg-rose-500/15 text-rose-700 dark:text-rose-300':
                    revealed && selectedChoice === opt.lemmaKey && opt.lemmaKey !== currentReviewWord.lemmaKey,
                  'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800':
                    !revealed
                }"
                @click="pickContextChoice(opt.lemmaKey)"
              >
                {{ opt.lemma }}
              </button>
            </div>
          </template>
        </div>

        <!-- Check Result Badge -->
        <div v-if="inputCheckResult !== 'idle'" class="flex justify-center">
          <span
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
            :class="
              inputCheckResult === 'correct'
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            "
          >
            <CheckCircle2 v-if="inputCheckResult === 'correct'" class="w-4 h-4" />
            <XCircle v-else class="w-4 h-4" />
            {{ inputCheckResult === 'correct' ? (isZh ? '回忆准确！' : 'Spot on!') : (isZh ? '再巩固一下' : 'Review carefully') }}
          </span>
        </div>

        <!-- Reveal Answer Button -->
        <div v-if="!revealed" class="flex justify-center">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
            @click="revealed = true"
          >
            <Eye class="w-4 h-4" />
            {{ isZh ? '显示答案与例句' : 'Reveal Answer' }}
          </button>
        </div>

        <!-- Revealed Full Card + SRS Rating Buttons -->
        <div v-else class="space-y-5 pt-4 border-t border-slate-200 dark:border-slate-800">
          <div class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 space-y-2">
            <div class="flex items-center justify-between">
              <div class="flex items-center gap-2">
                <span class="text-xl font-bold text-slate-900 dark:text-white">{{ currentReviewWord.lemma }}</span>
                <span class="text-xs font-mono text-indigo-600 dark:text-indigo-400">{{ currentReviewWord.phonetic }}</span>
              </div>
              <button
                type="button"
                class="p-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                @click="pronounce(currentReviewWord.lemma)"
              >
                <Volume2 class="w-4 h-4" />
              </button>
            </div>
            <p class="text-sm font-medium text-slate-800 dark:text-slate-100">
              {{ currentReviewWord.meanings.map((m) => m.zh).join('；') }}
            </p>
            <p class="text-xs text-slate-500 dark:text-slate-400">{{ currentReviewWord.definitionEn }}</p>
            <div v-if="currentWordExample" class="pt-2 border-t border-slate-200 dark:border-slate-700 text-xs space-y-0.5">
              <p class="text-slate-800 dark:text-slate-200">{{ currentWordExample.exampleEn }}</p>
              <p class="text-slate-500">{{ currentWordExample.exampleZh }}</p>
            </div>
          </div>

          <div class="grid grid-cols-4 gap-2">
            <button
              type="button"
              class="py-2.5 px-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-700 dark:text-rose-300 text-xs font-semibold"
              @click="rateCurrentWord('again')"
            >
              <div>{{ isZh ? '没记住' : 'Again' }}</div>
              <div class="text-[10px] opacity-75">1d</div>
            </button>
            <button
              type="button"
              class="py-2.5 px-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-700 dark:text-amber-300 text-xs font-semibold"
              @click="rateCurrentWord('hard')"
            >
              <div>{{ isZh ? '有点难' : 'Hard' }}</div>
              <div class="text-[10px] opacity-75">
                {{ settingsStore.settings.srsIntervalsDays[currentReviewWord.srsStepIndex] ?? 2 }}d
              </div>
            </button>
            <button
              type="button"
              class="py-2.5 px-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-700 dark:text-emerald-300 text-xs font-semibold"
              @click="rateCurrentWord('good')"
            >
              <div>{{ isZh ? '记住了' : 'Good' }}</div>
              <div class="text-[10px] opacity-75">
                {{ settingsStore.settings.srsIntervalsDays[Math.min(settingsStore.settings.srsIntervalsDays.length - 1, currentReviewWord.srsStepIndex + 1)] ?? 4 }}d
              </div>
            </button>
            <button
              type="button"
              class="py-2.5 px-2 rounded-xl bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 text-xs font-semibold"
              @click="rateCurrentWord('easy')"
            >
              <div>{{ isZh ? '非常熟练' : 'Easy' }}</div>
              <div class="text-[10px] opacity-75">
                {{ settingsStore.settings.srsIntervalsDays[Math.min(settingsStore.settings.srsIntervalsDays.length - 1, currentReviewWord.srsStepIndex + 2)] ?? 7 }}d
              </div>
            </button>
          </div>
        </div>
      </div>
    </section>

    <!-- TAB 3: SAVED SENTENCES -->
    <section v-else class="space-y-3">
      <div
        v-if="learningStore.savedSentenceList.length === 0"
        class="p-10 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500"
      >
        <Bookmark class="w-8 h-8 mx-auto mb-2 opacity-50" />
        {{ isZh ? '暂无收藏例句，在播放器或自由阅读模式中可一键收藏精彩例句。' : 'No saved sentences yet. Bookmark lines in Player or Reader mode.' }}
      </div>

      <div
        v-for="item in learningStore.savedSentenceList"
        :key="item.id"
        class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-4"
      >
        <div class="space-y-1">
          <div class="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
            {{ item.courseTitle }} · {{ item.sceneTitle }}
          </div>
          <p class="text-sm font-medium text-slate-900 dark:text-white">{{ item.textEn }}</p>
          <p class="text-xs text-slate-500">{{ item.textZh }}</p>
        </div>

        <div class="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            class="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white"
            @click="pronounce(item.textEn)"
          >
            <Volume2 class="w-4 h-4" />
          </button>
          <button
            type="button"
            class="p-2 rounded-lg text-rose-500 hover:bg-rose-500/10"
            @click="removeSavedSentence(item.id)"
          >
            <Trash2 class="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  </div>
</template>
