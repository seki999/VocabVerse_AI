<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  CheckCircle2,
  Filter,
  RotateCcw,
  Square,
  Volume2,
  XCircle,
  ClipboardCheck
} from 'lucide-vue-next'
import type {
  Course,
  Passage,
  Quiz,
  QuizAttemptRecord,
  QuizQuestionAnswerRecord,
  Scene,
  StoredCourseRecord,
  TargetWord
} from '@/types'
import { useSettingsStore } from '@/stores/settings'
import { useLearningStore } from '@/stores/learning'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useToastStore } from '@/stores/toast'
import { audioEngine } from '@/services/audioEngine'
import { resolveAudioUrl } from '@/services/assetResolver'
import { formatPercent } from '@/utils/format'
import MediaImage from '@/components/common/MediaImage.vue'
import WordHighlighter from '@/components/common/WordHighlighter.vue'
import PassageRenderer from './PassageRenderer.vue'

const props = defineProps<{
  course: Course
  courseRecord: StoredCourseRecord
  scene: Scene
}>()

const emit = defineEmits<{
  selectWord: [payload: { wordId: string; surfaceForm: string }]
  zoomImage: [payload: { src: string; alt: string; caption?: string }]
}>()

const settingsStore = useSettingsStore()
const learningStore = useLearningStore()
const vocabStore = useVocabularyStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const startedAt = ref(new Date().toISOString())
const submitted = ref(false)
const wrongOnlyMode = ref(false)
const wrongIdsSnapshot = ref<string[]>([])
const playingQuizId = ref<string | null>(null)

// Answers by quizId
const singleAnswers = ref<Record<string, string>>({})
const multiAnswers = ref<Record<string, string[]>>({})
const boolAnswers = ref<Record<string, boolean | null>>({})
const textAnswers = ref<Record<string, string>>({})
const selfRatings = ref<Record<string, 'needs-work' | 'partial' | 'good'>>({})

const passageMap = computed(() => {
  const m: Record<string, Passage> = {}
  for (const p of props.scene.passages) m[p.id] = p
  return m
})

const wordMap = computed(() => {
  const m: Record<string, TargetWord> = {}
  for (const w of props.course.targetWords) m[w.id] = w
  return m
})

const activeQuizzes = computed(() => {
  if (wrongOnlyMode.value && wrongIdsSnapshot.value.length > 0) {
    return props.scene.quizzes.filter((q) => wrongIdsSnapshot.value.includes(q.id))
  }
  return props.scene.quizzes
})

function isOpenEndedQuiz(quiz: Quiz): boolean {
  if (quiz.type === 'free-sentence') return true
  if ((quiz.type === 'en-to-zh' || quiz.type === 'zh-to-en') && (!quiz.options || quiz.options.length === 0)) {
    return true
  }
  return false
}

function toggleMultiOption(quizId: string, optId: string) {
  if (submitted.value) return
  const current = multiAnswers.value[quizId] || []
  if (current.includes(optId)) {
    multiAnswers.value[quizId] = current.filter((x) => x !== optId)
  } else {
    multiAnswers.value[quizId] = [...current, optId]
  }
}

function evaluateQuiz(quiz: Quiz): boolean | null {
  if (isOpenEndedQuiz(quiz)) {
    const rating = selfRatings.value[quiz.id]
    if (!rating) return null
    return rating === 'good'
  }

  if (quiz.type === 'multiple-choice') {
    const selected = [...(multiAnswers.value[quiz.id] || [])].sort()
    const expected = Array.isArray(quiz.correctAnswer) ? [...quiz.correctAnswer].sort() : []
    return selected.length === expected.length && selected.every((v, i) => v === expected[i])
  }

  if (quiz.type === 'true-false') {
    return boolAnswers.value[quiz.id] === Boolean(quiz.correctAnswer)
  }

  if (quiz.type === 'fill-in-blank' && (!quiz.options || quiz.options.length === 0)) {
    const userText = (textAnswers.value[quiz.id] || '').trim().toLowerCase()
    if (!userText) return false
    const accepted = [
      ...(quiz.acceptableAnswers || []),
      ...(typeof quiz.correctAnswer === 'string' ? [quiz.correctAnswer] : [])
    ].map((a) => a.trim().toLowerCase())
    return accepted.includes(userText)
  }

  // Choice-based types: single-choice, word-meaning-match, image-to-word, audio-to-word,
  // reading-comprehension, listening-comprehension, en-to-zh/zh-to-en with options
  const chosen = singleAnswers.value[quiz.id]
  if (!chosen) return false
  return chosen.trim().toLowerCase() === String(quiz.correctAnswer ?? '').trim().toLowerCase()
}

const summary = computed(() => {
  let gradable = 0
  let correct = 0
  const wrongIds: string[] = []

  for (const q of activeQuizzes.value) {
    const res = evaluateQuiz(q)
    if (res !== null) {
      gradable++
      if (res) correct++
      else wrongIds.push(q.id)
    } else if (isOpenEndedQuiz(q) && selfRatings.value[q.id] !== 'good') {
      wrongIds.push(q.id)
    }
  }

  return {
    gradable,
    correct,
    accuracy: gradable > 0 ? correct / gradable : 0,
    wrongIds
  }
})

async function playQuizAudio(quiz: Quiz) {
  playingQuizId.value = quiz.id
  const audioUrl = await resolveAudioUrl(quiz.audio, props.courseRecord)
  const text = quiz.audioTextEn || quiz.question
  const res = await audioEngine.play({
    audioUrl,
    textEn: text,
    accent: settingsStore.settings.preferredAccent,
    rate: settingsStore.settings.defaultPlaybackRate,
    volume: settingsStore.settings.defaultVolume,
    preferredEnglishVoiceUri: settingsStore.settings.preferredEnglishVoiceUri,
    languageMode: 'en-only',
    onEnd: () => {
      if (playingQuizId.value === quiz.id) playingQuizId.value = null
    },
    onError: (msg) => {
      playingQuizId.value = null
      toast.warning(msg)
    }
  })
  if (!res.started && res.warning) {
    playingQuizId.value = null
    toast.warning(res.warning)
  }
}

function stopAudio() {
  audioEngine.stop()
  playingQuizId.value = null
}

async function submitAll() {
  stopAudio()
  submitted.value = true
  const completedAt = new Date().toISOString()
  const durationSeconds = Math.max(
    5,
    Math.round((new Date(completedAt).getTime() - new Date(startedAt.value).getTime()) / 1000)
  )

  const answerRecords: QuizQuestionAnswerRecord[] = []

  for (const q of activeQuizzes.value) {
    const isCorrect = evaluateQuiz(q)
    let userAnswer: string | string[] | boolean | null = null
    if (q.type === 'multiple-choice') userAnswer = multiAnswers.value[q.id] || []
    else if (q.type === 'true-false') userAnswer = boolAnswers.value[q.id] ?? null
    else if (isOpenEndedQuiz(q) || (q.type === 'fill-in-blank' && !q.options?.length)) {
      userAnswer = textAnswers.value[q.id] || ''
    } else {
      userAnswer = singleAnswers.value[q.id] || null
    }

    answerRecords.push({
      quizId: q.id,
      userAnswer,
      isCorrect,
      selfRating: selfRatings.value[q.id],
      targetWordIds: q.targetWordIds
    })

    if (isCorrect !== null) {
      const lemmas = q.targetWordIds
        .map((id) => wordMap.value[id]?.lemma)
        .filter((l): l is string => Boolean(l))
      if (lemmas.length) {
        await vocabStore.recordQuizResult(lemmas, isCorrect, settingsStore.settings.srsIntervalsDays)
      }
    }
  }

  const attempt: QuizAttemptRecord = {
    id: `quiz-${props.course.courseId}-${props.scene.id}-${Date.now()}`,
    courseId: props.course.courseId,
    sceneId: props.scene.id,
    isToeic: false,
    examMode: 'standard',
    startedAt: startedAt.value,
    completedAt,
    durationSeconds,
    totalGradable: summary.value.gradable,
    correctCount: summary.value.correct,
    accuracy: summary.value.accuracy,
    answers: answerRecords
  }

  await learningStore.recordQuizAttempt(attempt)
  toast.success(
    isZh.value
      ? `测验提交完成！正确率 ${formatPercent(summary.value.accuracy)}`
      : `Quiz submitted! Accuracy: ${formatPercent(summary.value.accuracy)}`
  )
}

function resetQuiz(onlyWrong = false) {
  stopAudio()
  if (onlyWrong) {
    wrongIdsSnapshot.value = [...summary.value.wrongIds]
    wrongOnlyMode.value = true
  } else {
    wrongIdsSnapshot.value = []
    wrongOnlyMode.value = false
  }
  submitted.value = false
  startedAt.value = new Date().toISOString()
  singleAnswers.value = {}
  multiAnswers.value = {}
  boolAnswers.value = {}
  textAnswers.value = {}
  selfRatings.value = {}
}

const quizTypeLabels: Record<Quiz['type'], string> = {
  'single-choice': 'Single Choice',
  'multiple-choice': 'Multiple Choice',
  'true-false': 'True / False',
  'fill-in-blank': 'Fill in the Blank',
  'word-meaning-match': 'Word Meaning',
  'image-to-word': 'Image to Word',
  'audio-to-word': 'Audio to Word',
  'reading-comprehension': 'Reading',
  'listening-comprehension': 'Listening',
  'en-to-zh': 'EN → ZH',
  'zh-to-en': 'ZH → EN',
  'free-sentence': 'Free Sentence'
}

watch(
  () => props.scene.id,
  () => resetQuiz(false)
)

onUnmounted(() => stopAudio())
</script>

<template>
  <div class="space-y-6">
    <!-- Post-Submission Summary -->
    <div
      v-if="submitted"
      class="p-6 rounded-2xl bg-gradient-to-br from-indigo-600/10 to-emerald-500/10 border border-indigo-500/30 flex flex-wrap items-center justify-between gap-4"
    >
      <div>
        <div class="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          {{ t.quiz.accuracy }}
        </div>
        <div class="mt-1 text-3xl font-bold text-slate-900 dark:text-white">
          {{ formatPercent(summary.accuracy) }}
          <span class="text-base font-normal text-slate-500 dark:text-slate-400 ml-2">
            ({{ summary.correct }} / {{ summary.gradable }} {{ isZh ? '客观题' : 'graded' }})
          </span>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <button
          v-if="summary.wrongIds.length > 0"
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold"
          @click="resetQuiz(true)"
        >
          <Filter class="w-4 h-4" />
          {{ t.quiz.reviewWrongOnly }} ({{ summary.wrongIds.length }})
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
          @click="resetQuiz(false)"
        >
          <RotateCcw class="w-4 h-4" />
          {{ t.quiz.retakeAll }}
        </button>
      </div>
    </div>

    <div v-if="activeQuizzes.length === 0" class="p-8 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-500">
      {{ isZh ? '当前场景暂无练习题。' : 'No practice quizzes in this scene yet.' }}
    </div>

    <!-- Questions List -->
    <div
      v-for="(quiz, qIdx) in activeQuizzes"
      :key="quiz.id"
      class="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4"
    >
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div class="flex items-center gap-2">
          <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300">
            Q{{ qIdx + 1 }}
          </span>
          <span class="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {{ quizTypeLabels[quiz.type] }}
          </span>
        </div>

        <span
          v-if="submitted && evaluateQuiz(quiz) !== null"
          class="inline-flex items-center gap-1 text-xs font-semibold"
          :class="evaluateQuiz(quiz) ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'"
        >
          <CheckCircle2 v-if="evaluateQuiz(quiz)" class="w-4 h-4" />
          <XCircle v-else class="w-4 h-4" />
          {{ evaluateQuiz(quiz) ? (isZh ? '正确' : 'Correct') : (isZh ? '错误' : 'Incorrect') }}
        </span>
      </div>

      <!-- Associated Passage if any -->
      <PassageRenderer
        v-if="quiz.passageId && passageMap[quiz.passageId]"
        :passage="passageMap[quiz.passageId]"
        :target-words="course.targetWords"
        :course-record="courseRecord"
        :show-translation="submitted"
        @select-word="emit('selectWord', $event)"
        @zoom-image="emit('zoomImage', $event)"
      />

      <!-- Quiz Image -->
      <MediaImage
        v-if="quiz.image"
        :asset="quiz.image"
        :course-record="courseRecord"
        aspect-class="aspect-[16/9] max-w-md"
        zoomable
        @zoom="emit('zoomImage', $event)"
      />

      <!-- Quiz Audio -->
      <div v-if="quiz.audio || quiz.audioTextEn || quiz.type === 'audio-to-word' || quiz.type === 'listening-comprehension'">
        <button
          v-if="playingQuizId !== quiz.id"
          type="button"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
          @click="playQuizAudio(quiz)"
        >
          <Volume2 class="w-4 h-4" />
          {{ isZh ? '播放语音提示' : 'Play Audio Prompt' }}
        </button>
        <button
          v-else
          type="button"
          class="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-rose-600 text-white text-xs font-semibold"
          @click="stopAudio"
        >
          <Square class="w-3.5 h-3.5" />
          {{ isZh ? '停止播放' : 'Stop' }}
        </button>
      </div>

      <!-- Question Text -->
      <div class="space-y-1">
        <p class="text-sm sm:text-base font-medium text-slate-900 dark:text-white leading-relaxed">
          <WordHighlighter
            :text="quiz.question"
            :target-words="course.targetWords"
            @select-word="emit('selectWord', $event)"
          />
        </p>
        <p v-if="quiz.questionZh" class="text-xs text-slate-500 dark:text-slate-400">
          {{ quiz.questionZh }}
        </p>
      </div>

      <!-- 1. Open-Ended: free-sentence / free translation -->
      <div v-if="isOpenEndedQuiz(quiz)" class="space-y-3">
        <textarea
          v-model="textAnswers[quiz.id]"
          rows="3"
          :placeholder="isZh ? '请输入你的英语句子或翻译...' : 'Write your sentence or translation here...'"
          class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />

        <!-- Reference Answer & Honest Self-Evaluation -->
        <div
          v-if="submitted || (textAnswers[quiz.id] && textAnswers[quiz.id].trim().length > 0)"
          class="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-300/60 dark:border-amber-700/50 space-y-3"
        >
          <div class="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
            <ClipboardCheck class="w-4 h-4" />
            {{ t.quiz.selfEvalTitle }}
          </div>

          <div v-if="quiz.referenceAnswer" class="text-sm text-slate-800 dark:text-slate-100">
            <span class="text-xs font-semibold text-slate-500 mr-1">{{ t.quiz.referenceAnswer }}:</span>
            {{ quiz.referenceAnswer }}
            <p v-if="quiz.referenceAnswerZh" class="text-xs text-slate-500 mt-0.5">{{ quiz.referenceAnswerZh }}</p>
          </div>

          <ul v-if="quiz.evaluationChecklist?.length" class="list-disc list-inside text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
            <li v-for="(item, i) in quiz.evaluationChecklist" :key="i">{{ item }}</li>
          </ul>

          <div class="flex flex-wrap gap-2">
            <button
              v-for="opt in [
                { id: 'needs-work', label: t.quiz.selfNeedsWork },
                { id: 'partial', label: t.quiz.selfPartial },
                { id: 'good', label: t.quiz.selfGood }
              ] as const"
              :key="opt.id"
              type="button"
              class="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
              :class="
                selfRatings[quiz.id] === opt.id
                  ? 'bg-indigo-600 border-indigo-600 text-white'
                  : 'border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              "
              @click="selfRatings[quiz.id] = opt.id"
            >
              {{ opt.label }}
            </button>
          </div>
        </div>
      </div>

      <!-- 2. True / False -->
      <div v-else-if="quiz.type === 'true-false'" class="flex gap-3">
        <button
          v-for="val in [true, false]"
          :key="String(val)"
          type="button"
          :disabled="submitted"
          class="flex-1 py-2.5 px-4 rounded-xl border text-sm font-semibold transition-all"
          :class="{
            'border-indigo-500 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300':
              boolAnswers[quiz.id] === val && !submitted,
            'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300':
              submitted && Boolean(quiz.correctAnswer) === val,
            'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300':
              submitted && boolAnswers[quiz.id] === val && Boolean(quiz.correctAnswer) !== val,
            'border-slate-200 dark:border-slate-700':
              boolAnswers[quiz.id] !== val && !(submitted && Boolean(quiz.correctAnswer) === val)
          }"
          @click="boolAnswers[quiz.id] = val"
        >
          {{ val ? (isZh ? '正确 (True)' : 'True') : (isZh ? '错误 (False)' : 'False') }}
        </button>
      </div>

      <!-- 3. Fill in the Blank (text input when no options) -->
      <div v-else-if="quiz.type === 'fill-in-blank' && (!quiz.options || quiz.options.length === 0)">
        <input
          v-model="textAnswers[quiz.id]"
          type="text"
          :disabled="submitted"
          :placeholder="isZh ? '输入缺失的英文单词或词形...' : 'Type the missing English word...'"
          class="w-full max-w-md px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <!-- 4. Multiple Choice (Checkboxes) -->
      <div v-else-if="quiz.type === 'multiple-choice'" class="space-y-2">
        <p class="text-xs text-slate-500">{{ isZh ? '多选题：可选择多个正确选项' : 'Select all correct options' }}</p>
        <button
          v-for="opt in quiz.options || []"
          :key="opt.id"
          type="button"
          :disabled="submitted"
          class="w-full flex items-center gap-3 p-3 rounded-xl border text-left transition-colors"
          :class="{
            'border-indigo-500 bg-indigo-500/10':
              (multiAnswers[quiz.id] || []).includes(opt.id) && !submitted,
            'border-emerald-500 bg-emerald-500/10':
              submitted && Array.isArray(quiz.correctAnswer) && quiz.correctAnswer.includes(opt.id),
            'border-rose-500 bg-rose-500/10':
              submitted &&
              (multiAnswers[quiz.id] || []).includes(opt.id) &&
              !(Array.isArray(quiz.correctAnswer) && quiz.correctAnswer.includes(opt.id)),
            'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60':
              !(multiAnswers[quiz.id] || []).includes(opt.id)
          }"
          @click="toggleMultiOption(quiz.id, opt.id)"
        >
          <span
            class="w-5 h-5 rounded border flex items-center justify-center text-xs font-bold shrink-0"
            :class="
              (multiAnswers[quiz.id] || []).includes(opt.id)
                ? 'bg-indigo-600 border-indigo-600 text-white'
                : 'border-slate-300 dark:border-slate-600'
            "
          >
            {{ (multiAnswers[quiz.id] || []).includes(opt.id) ? '✓' : '' }}
          </span>
          <span class="text-sm">{{ opt.textEn }}</span>
        </button>
      </div>

      <!-- 5. Standard Choice Types -->
      <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <button
          v-for="(opt, oIdx) in quiz.options || []"
          :key="opt.id"
          type="button"
          :disabled="submitted"
          class="flex items-start gap-3 p-3 rounded-xl border text-left transition-all"
          :class="{
            'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500':
              singleAnswers[quiz.id] === opt.id && !submitted,
            'border-emerald-500 bg-emerald-500/10':
              submitted && String(quiz.correctAnswer) === opt.id,
            'border-rose-500 bg-rose-500/10':
              submitted && singleAnswers[quiz.id] === opt.id && String(quiz.correctAnswer) !== opt.id,
            'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/60':
              singleAnswers[quiz.id] !== opt.id && !(submitted && String(quiz.correctAnswer) === opt.id)
          }"
          @click="singleAnswers[quiz.id] = opt.id"
        >
          <span
            class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
            :class="
              singleAnswers[quiz.id] === opt.id
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            "
          >
            {{ String.fromCharCode(65 + oIdx) }}
          </span>
          <div class="flex-1">
            <div class="text-sm text-slate-900 dark:text-slate-100">{{ opt.textEn }}</div>
            <div v-if="opt.textZh && submitted" class="text-xs text-slate-500 mt-0.5">{{ opt.textZh }}</div>
          </div>
        </button>
      </div>

      <!-- Post-Submit Bilingual Explanation -->
      <div
        v-if="submitted"
        class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs sm:text-sm"
      >
        <div class="font-semibold text-slate-700 dark:text-slate-200">
          {{ t.quiz.explanation }}
          <span v-if="!isOpenEndedQuiz(quiz) && quiz.correctAnswer !== undefined && quiz.correctAnswer !== null" class="ml-2 text-emerald-600 dark:text-emerald-400">
            ({{ isZh ? '参考答案' : 'Answer' }}: {{ Array.isArray(quiz.correctAnswer) ? quiz.correctAnswer.join(', ') : quiz.correctAnswer }})
          </span>
        </div>
        <p class="text-slate-700 dark:text-slate-200 leading-relaxed">{{ quiz.explanationEn }}</p>
        <p class="text-slate-500 dark:text-slate-400 leading-relaxed">{{ quiz.explanationZh }}</p>

        <div v-if="quiz.targetWordIds.length" class="flex flex-wrap items-center gap-1.5 pt-1">
          <span class="text-xs text-slate-500">{{ t.quiz.relatedWords }}:</span>
          <button
            v-for="wid in quiz.targetWordIds"
            :key="wid"
            type="button"
            class="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-500/25"
            @click="wordMap[wid] && emit('selectWord', { wordId: wid, surfaceForm: wordMap[wid].lemma })"
          >
            {{ wordMap[wid]?.lemma || wid }}
          </button>
        </div>
      </div>
    </div>

    <div v-if="activeQuizzes.length > 0 && !submitted" class="flex justify-end">
      <button
        type="button"
        class="px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold text-sm shadow-md"
        @click="submitAll"
      >
        {{ t.quiz.submitAll }}
      </button>
    </div>
  </div>
</template>
