<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import {
  AlertCircle,
  BookOpenCheck,
  CheckCircle2,
  Clock,
  Eye,
  Headphones,
  RotateCcw,
  ShieldAlert,
  Square,
  Volume2,
  XCircle
} from 'lucide-vue-next'
import type {
  Course,
  Passage,
  Quiz,
  QuizAttemptRecord,
  QuizQuestionAnswerRecord,
  Scene,
  StoredCourseRecord,
  TargetWord,
  ToeicPartNumber
} from '@/types'
import { useSettingsStore } from '@/stores/settings'
import { useLearningStore } from '@/stores/learning'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useToastStore } from '@/stores/toast'
import { audioEngine } from '@/services/audioEngine'
import { resolveAudioUrl } from '@/services/assetResolver'
import { formatClock, formatPercent } from '@/utils/format'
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

const mode = ref<'study' | 'exam'>('study')
const examStarted = ref(false)
const examSubmitted = ref(false)
const startedAt = ref<string>(new Date().toISOString())

// Study mode toggles
const showTranscript = ref(false)
const showTranslation = ref(false)
const checkedStudyIds = ref<Record<string, boolean>>({})

// Answers & audio play counters
const answers = ref<Record<string, string>>({})
const audioPlaysUsed = ref<Record<string, number>>({})
const playingKey = ref<string | null>(null)
const selectedPartFilter = ref<ToeicPartNumber | 'all'>('all')

// Countdown timer for formal exam mode
const totalTimeSeconds = computed(() => (props.scene.toeicConfig?.timeLimitMinutes ?? 25) * 60)
const remainingSeconds = ref(totalTimeSeconds.value)
let timerHandle: ReturnType<typeof setInterval> | null = null

const partNames: Record<ToeicPartNumber, { en: string; zh: string; isListening: boolean }> = {
  1: { en: 'Part 1: Photographs', zh: 'Part 1：图片描述', isListening: true },
  2: { en: 'Part 2: Question-Response', zh: 'Part 2：应答问题', isListening: true },
  3: { en: 'Part 3: Conversations', zh: 'Part 3：简短对话', isListening: true },
  4: { en: 'Part 4: Talks', zh: 'Part 4：简短独白', isListening: true },
  5: { en: 'Part 5: Incomplete Sentences', zh: 'Part 5：单句填空', isListening: false },
  6: { en: 'Part 6: Text Completion', zh: 'Part 6：短文填空', isListening: false },
  7: { en: 'Part 7: Reading Comprehension', zh: 'Part 7：阅读理解', isListening: false }
}

const availableParts = computed<ToeicPartNumber[]>(() => {
  const set = new Set<ToeicPartNumber>()
  for (const q of props.scene.quizzes) {
    if (q.toeicPart) set.add(q.toeicPart)
  }
  return Array.from(set).sort((a, b) => a - b)
})

const filteredQuizzes = computed(() => {
  if (selectedPartFilter.value === 'all' || mode.value === 'exam') {
    return props.scene.quizzes
  }
  return props.scene.quizzes.filter((q) => q.toeicPart === selectedPartFilter.value)
})

const passageMap = computed(() => {
  const map: Record<string, Passage> = {}
  for (const p of props.scene.passages) map[p.id] = p
  return map
})

const wordMap = computed(() => {
  const map: Record<string, TargetWord> = {}
  for (const w of props.course.targetWords) map[w.id] = w
  return map
})

// Group consecutive questions that share the same passageId / passageIds so multi-question groups render cleanly together
interface QuestionGroup {
  groupKey: string
  toeicPart: ToeicPartNumber | null
  passages: Passage[]
  quizzes: Quiz[]
}

const groupedQuizzes = computed<QuestionGroup[]>(() => {
  const groups: QuestionGroup[] = []
  for (const q of filteredQuizzes.value) {
    const pIds = q.passageIds?.length ? q.passageIds : q.passageId ? [q.passageId] : []
    const groupKey = pIds.length ? `p:${pIds.join('+')}` : `q:${q.id}`
    const prev = groups[groups.length - 1]
    if (prev && prev.groupKey === groupKey && pIds.length > 0) {
      prev.quizzes.push(q)
    } else {
      const passages = pIds.map((id) => passageMap.value[id]).filter(Boolean)
      groups.push({
        groupKey,
        toeicPart: q.toeicPart ?? null,
        passages,
        quizzes: [q]
      })
    }
  }
  return groups
})

const isExamActiveLocked = computed(() => mode.value === 'exam' && examStarted.value && !examSubmitted.value)

function getMaxPlays(quizOrPart: { maxAudioPlaysInExam?: number; toeicPart?: ToeicPartNumber | null }): number {
  if (mode.value === 'study' || examSubmitted.value) return Infinity
  return quizOrPart.maxAudioPlaysInExam ?? props.scene.toeicConfig?.listeningPlayLimit ?? 1
}

function getPlaysLeft(audioKey: string, maxPlays: number): number {
  if (!Number.isFinite(maxPlays)) return Infinity
  const used = audioPlaysUsed.value[audioKey] || 0
  return Math.max(0, maxPlays - used)
}

function stopTimer() {
  if (timerHandle) {
    clearInterval(timerHandle)
    timerHandle = null
  }
}

function startFormalExam() {
  audioEngine.stop()
  playingKey.value = null
  mode.value = 'exam'
  examStarted.value = true
  examSubmitted.value = false
  answers.value = {}
  audioPlaysUsed.value = {}
  checkedStudyIds.value = {}
  showTranscript.value = false
  showTranslation.value = false
  selectedPartFilter.value = 'all'
  startedAt.value = new Date().toISOString()
  remainingSeconds.value = totalTimeSeconds.value

  stopTimer()
  timerHandle = setInterval(() => {
    if (remainingSeconds.value > 0) {
      remainingSeconds.value--
    } else {
      stopTimer()
      void submitExam()
    }
  }, 1000)
}

function switchToStudyMode() {
  stopTimer()
  audioEngine.stop()
  playingKey.value = null
  mode.value = 'study'
  examStarted.value = false
  examSubmitted.value = false
}

function stopPlayback() {
  audioEngine.stop()
  playingKey.value = null
}

async function playQuizAudio(quiz: Quiz) {
  const audioKey = `quiz:${quiz.id}`
  const maxPlays = getMaxPlays(quiz)
  if (getPlaysLeft(audioKey, maxPlays) <= 0) {
    toast.warning(isZh.value ? '正式考试模式下该题听力播放次数已用完' : 'Listening play limit reached in Exam Mode')
    return
  }

  audioPlaysUsed.value[audioKey] = (audioPlaysUsed.value[audioKey] || 0) + 1
  playingKey.value = audioKey

  const audioUrl = await resolveAudioUrl(quiz.audio, props.courseRecord)
  const fallbackText =
    quiz.audioTextEn ||
    (quiz.toeicPart === 1 && quiz.options
      ? quiz.options.map((o, idx) => `Option ${String.fromCharCode(65 + idx)}. ${o.textEn}`).join('. ')
      : quiz.question)

  const res = await audioEngine.play({
    audioUrl,
    textEn: fallbackText,
    accent: settingsStore.settings.preferredAccent,
    rate: settingsStore.settings.defaultPlaybackRate,
    volume: settingsStore.settings.defaultVolume,
    preferredEnglishVoiceUri: settingsStore.settings.preferredEnglishVoiceUri,
    languageMode: 'en-only',
    onEnd: () => {
      if (playingKey.value === audioKey) playingKey.value = null
    },
    onError: (msg) => {
      playingKey.value = null
      toast.warning(msg)
    }
  })

  if (!res.started && res.warning) {
    playingKey.value = null
    toast.warning(res.warning)
  }
}

async function playListeningPassage(passage: Passage, toeicPart: ToeicPartNumber | null) {
  const audioKey = `passage:${passage.id}`
  const maxPlays = getMaxPlays({ toeicPart })
  if (getPlaysLeft(audioKey, maxPlays) <= 0) {
    toast.warning(isZh.value ? '正式考试模式下该段听力播放次数已用完' : 'Listening play limit reached in Exam Mode')
    return
  }

  audioPlaysUsed.value[audioKey] = (audioPlaysUsed.value[audioKey] || 0) + 1
  playingKey.value = audioKey

  const audioUrl = await resolveAudioUrl(passage.audio, props.courseRecord)
  if (audioUrl) {
    const res = await audioEngine.play({
      audioUrl,
      textEn: passage.textEn,
      accent: settingsStore.settings.preferredAccent,
      rate: settingsStore.settings.defaultPlaybackRate,
      volume: settingsStore.settings.defaultVolume,
      languageMode: 'en-only',
      onEnd: () => {
        if (playingKey.value === audioKey) playingKey.value = null
      },
      onError: (msg) => {
        playingKey.value = null
        toast.warning(msg)
      }
    })
    if (res.started) return
  }

  // If passage links to multi-speaker segments, play them sequentially with speaker voices!
  const linkedSegments = (passage.segmentIds || [])
    .map((id) => props.scene.segments.find((s) => s.id === id))
    .filter((s): s is NonNullable<typeof s> => Boolean(s))

  if (linkedSegments.length > 0) {
    let idx = 0
    const playNext = async () => {
      if (playingKey.value !== audioKey) return
      if (idx >= linkedSegments.length) {
        playingKey.value = null
        return
      }
      const seg = linkedSegments[idx++]
      const speaker = props.scene.speakers.find((sp) => sp.id === seg.speakerId)
      const segAudio = await resolveAudioUrl(seg.audio, props.courseRecord)
      const res = await audioEngine.play({
        audioUrl: segAudio,
        textEn: seg.textEn,
        accent: speaker?.accent || settingsStore.settings.preferredAccent,
        gender: speaker?.gender,
        voiceHint: speaker?.voiceHint,
        rate: settingsStore.settings.defaultPlaybackRate,
        volume: settingsStore.settings.defaultVolume,
        preferredEnglishVoiceUri: settingsStore.settings.preferredEnglishVoiceUri,
        languageMode: 'en-only',
        onEnd: () => {
          void playNext()
        },
        onError: (msg) => {
          playingKey.value = null
          toast.warning(msg)
        }
      })
      if (!res.started && res.warning) {
        playingKey.value = null
        toast.warning(res.warning)
      }
    }
    void playNext()
    return
  }

  // Fallback: speak passage textEn directly
  const res = await audioEngine.play({
    textEn: passage.textEn,
    accent: settingsStore.settings.preferredAccent,
    rate: settingsStore.settings.defaultPlaybackRate,
    volume: settingsStore.settings.defaultVolume,
    preferredEnglishVoiceUri: settingsStore.settings.preferredEnglishVoiceUri,
    languageMode: 'en-only',
    onEnd: () => {
      if (playingKey.value === audioKey) playingKey.value = null
    },
    onError: (msg) => {
      playingKey.value = null
      toast.warning(msg)
    }
  })
  if (!res.started && res.warning) {
    playingKey.value = null
    toast.warning(res.warning)
  }
}

function isQuestionCorrect(quiz: Quiz): boolean {
  const ans = answers.value[quiz.id]
  if (ans === undefined || ans === '') return false
  return String(ans).trim().toLowerCase() === String(quiz.correctAnswer).trim().toLowerCase()
}

function shouldRevealQuestion(quizId: string): boolean {
  if (mode.value === 'study') return Boolean(checkedStudyIds.value[quizId])
  return examSubmitted.value
}

const scoreSummary = computed(() => {
  const total = props.scene.quizzes.length
  let correct = 0
  const byPart: Record<number, { total: number; correct: number }> = {}

  for (const q of props.scene.quizzes) {
    const ok = isQuestionCorrect(q)
    if (ok) correct++
    const p = q.toeicPart || 0
    if (!byPart[p]) byPart[p] = { total: 0, correct: 0 }
    byPart[p].total++
    if (ok) byPart[p].correct++
  }

  return {
    total,
    correct,
    accuracy: total > 0 ? correct / total : 0,
    byPart
  }
})

async function submitExam() {
  stopTimer()
  stopPlayback()
  examSubmitted.value = true

  const completedAt = new Date().toISOString()
  const durationSeconds = Math.max(
    5,
    Math.round((new Date(completedAt).getTime() - new Date(startedAt.value).getTime()) / 1000)
  )

  const answerRecords: QuizQuestionAnswerRecord[] = []
  for (const q of props.scene.quizzes) {
    const ok = isQuestionCorrect(q)
    answerRecords.push({
      quizId: q.id,
      userAnswer: answers.value[q.id] ?? null,
      isCorrect: ok,
      targetWordIds: q.targetWordIds
    })

    const lemmas = q.targetWordIds.map((id) => wordMap.value[id]?.lemma).filter((l): l is string => Boolean(l))
    if (lemmas.length) {
      await vocabStore.recordQuizResult(lemmas, ok, settingsStore.settings.srsIntervalsDays)
    }
  }

  const attempt: QuizAttemptRecord = {
    id: `toeic-${props.course.courseId}-${props.scene.id}-${Date.now()}`,
    courseId: props.course.courseId,
    sceneId: props.scene.id,
    isToeic: true,
    examMode: mode.value,
    startedAt: startedAt.value,
    completedAt,
    durationSeconds,
    totalGradable: scoreSummary.value.total,
    correctCount: scoreSummary.value.correct,
    accuracy: scoreSummary.value.accuracy,
    answers: answerRecords
  }

  await learningStore.recordQuizAttempt(attempt)
  toast.success(
    isZh.value
      ? `模拟考试交卷完成！本次正确率 ${formatPercent(scoreSummary.value.accuracy)}`
      : `Mock exam submitted! Practice accuracy: ${formatPercent(scoreSummary.value.accuracy)}`
  )
}

watch(
  () => props.scene.id,
  () => {
    switchToStudyMode()
  }
)

onUnmounted(() => {
  stopTimer()
  stopPlayback()
})
</script>

<template>
  <div class="space-y-6">
    <!-- Disclaimer Banner -->
    <div
      class="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/35 border border-amber-300/80 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs sm:text-sm"
    >
      <ShieldAlert class="w-5 h-5 shrink-0 text-amber-500 mt-0.5" />
      <p>{{ t.toeic.disclaimer }}</p>
    </div>

    <!-- Mode Switcher & Controls Bar -->
    <div
      class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4"
    >
      <div class="flex items-center gap-2">
        <button
          type="button"
          class="px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
          :class="
            mode === 'study'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          "
          @click="switchToStudyMode"
        >
          <BookOpenCheck class="w-4 h-4 inline mr-1.5" />
          {{ t.toeic.studyMode }}
        </button>

        <button
          type="button"
          class="px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
          :class="
            mode === 'exam'
              ? 'bg-rose-600 text-white shadow-xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
          "
          @click="mode = 'exam'"
        >
          <Clock class="w-4 h-4 inline mr-1.5" />
          {{ t.toeic.examMode }}
        </button>
      </div>

      <!-- Study Mode Toggles -->
      <div v-if="mode === 'study'" class="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg border font-medium transition-colors"
          :class="
            showTranscript
              ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          "
          @click="showTranscript = !showTranscript"
        >
          <Eye class="w-3.5 h-3.5 inline mr-1" />
          {{ t.toeic.showTranscript }}
        </button>

        <button
          type="button"
          class="px-3 py-1.5 rounded-lg border font-medium transition-colors"
          :class="
            showTranslation
              ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          "
          @click="showTranslation = !showTranslation"
        >
          {{ t.toeic.showTranslation }}
        </button>
      </div>

      <!-- Formal Exam Status / Timer -->
      <div v-else class="flex items-center gap-3">
        <div
          v-if="examStarted"
          class="flex items-center gap-2 px-3 py-1.5 rounded-lg font-mono text-sm font-bold"
          :class="
            remainingSeconds < 120
              ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
          "
        >
          <Clock class="w-4 h-4" />
          {{ t.toeic.timeRemaining }}: {{ formatClock(remainingSeconds) }}
        </div>

        <button
          v-if="!examStarted"
          type="button"
          class="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold"
          @click="startFormalExam"
        >
          {{ t.toeic.startExam }}
        </button>

        <button
          v-else-if="!examSubmitted"
          type="button"
          class="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold"
          @click="submitExam"
        >
          {{ t.toeic.submitExam }}
        </button>

        <button
          v-else
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-medium"
          @click="startFormalExam"
        >
          <RotateCcw class="w-4 h-4" />
          {{ t.quiz.retakeAll }}
        </button>
      </div>
    </div>

    <!-- Exam Mode Start Gate -->
    <div
      v-if="mode === 'exam' && !examStarted"
      class="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-4"
    >
      <h2 class="text-xl font-bold text-slate-900 dark:text-white">
        {{ isZh ? '正式 TOEIC 模拟考试说明' : 'Formal TOEIC Mock Exam Instructions' }}
      </h2>
      <p class="text-sm text-slate-600 dark:text-slate-300 max-w-2xl mx-auto leading-relaxed">
        {{
          isZh
            ? scene.toeicConfig?.instructionsZh ||
              '正式考试模式将隐藏所有听力字幕、中文翻译与即时答案，并限制每道听力题的播放次数。请在倒计时结束前完成作答并提交评分。'
            : scene.toeicConfig?.instructionsEn ||
              'Formal Exam Mode hides transcripts, translations, and answers until submission, enforces audio playback limits, and tracks a countdown timer.'
        }}
      </p>
      <div class="flex flex-wrap justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
        <span class="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800">
          {{ scene.quizzes.length }} {{ isZh ? '道题目' : 'Questions' }}
        </span>
        <span class="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800">
          {{ scene.toeicConfig?.timeLimitMinutes ?? 25 }} {{ isZh ? '分钟限时' : 'min limit' }}
        </span>
        <span class="px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800">
          {{ isZh ? `听力限播 ${scene.toeicConfig?.listeningPlayLimit ?? 1} 次` : `Listening limit: ${scene.toeicConfig?.listeningPlayLimit ?? 1}x` }}
        </span>
      </div>
      <div>
        <button
          type="button"
          class="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-sm shadow-md"
          @click="startFormalExam"
        >
          {{ t.toeic.startExam }}
        </button>
      </div>
    </div>

    <!-- Results Summary Card after Exam Submission -->
    <div
      v-if="examSubmitted"
      class="p-6 rounded-2xl bg-gradient-to-br from-indigo-600/10 to-cyan-500/10 border border-indigo-500/30 space-y-4"
    >
      <div class="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div class="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            {{ isZh ? '模拟考试成绩报告（非官方换算分）' : 'Mock Exam Accuracy Summary (Practice Only)' }}
          </div>
          <div class="mt-1 text-3xl font-bold text-slate-900 dark:text-white">
            {{ formatPercent(scoreSummary.accuracy) }}
            <span class="text-base font-normal text-slate-500 dark:text-slate-400 ml-2">
              ({{ scoreSummary.correct }} / {{ scoreSummary.total }})
            </span>
          </div>
        </div>

        <div class="flex flex-wrap gap-2">
          <div
            v-for="part in availableParts"
            :key="part"
            class="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs"
          >
            <span class="font-semibold">Part {{ part }}:</span>
            <span class="ml-1 text-indigo-600 dark:text-indigo-400 font-bold">
              {{ scoreSummary.byPart[part]?.correct ?? 0 }}/{{ scoreSummary.byPart[part]?.total ?? 0 }}
            </span>
          </div>
        </div>
      </div>
    </div>

    <!-- Part Filter Pills (Study Mode only) -->
    <div v-if="mode === 'study' && availableParts.length > 1" class="flex flex-wrap gap-2">
      <button
        type="button"
        class="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
        :class="
          selectedPartFilter === 'all'
            ? 'bg-indigo-600 border-indigo-600 text-white'
            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
        "
        @click="selectedPartFilter = 'all'"
      >
        {{ isZh ? `全部题型 (${scene.quizzes.length})` : `All Parts (${scene.quizzes.length})` }}
      </button>
      <button
        v-for="part in availableParts"
        :key="part"
        type="button"
        class="px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors"
        :class="
          selectedPartFilter === part
            ? 'bg-indigo-600 border-indigo-600 text-white'
            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
        "
        @click="selectedPartFilter = part"
      >
        {{ isZh ? partNames[part].zh : partNames[part].en }}
      </button>
    </div>

    <!-- Question Groups -->
    <div v-if="mode === 'study' || examStarted" class="space-y-6">
      <div
        v-for="group in groupedQuizzes"
        :key="group.groupKey"
        class="p-5 sm:p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5"
      >
        <!-- Part Badge -->
        <div v-if="group.toeicPart" class="flex items-center justify-between gap-2 flex-wrap">
          <span
            class="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold"
            :class="
              partNames[group.toeicPart].isListening
                ? 'bg-purple-500/15 text-purple-700 dark:text-purple-300'
                : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
            "
          >
            <Headphones v-if="partNames[group.toeicPart].isListening" class="w-3.5 h-3.5" />
            {{ isZh ? partNames[group.toeicPart].zh : partNames[group.toeicPart].en }}
          </span>
          <span v-if="group.quizzes.length > 1" class="text-xs text-slate-500 dark:text-slate-400">
            {{ isZh ? `共用材料（${group.quizzes.length} 题）` : `Shared material (${group.quizzes.length} questions)` }}
          </span>
        </div>

        <!-- Shared Passages (Single or Multi-Passage Part 3/4/6/7) -->
        <div v-if="group.passages.length" class="space-y-4">
          <div v-for="passage in group.passages" :key="passage.id" class="space-y-2.5">
            <!-- Listening Audio Bar for Part 3 / 4 listening-script -->
            <div
              v-if="passage.format === 'listening-script' || passage.audio || (passage.segmentIds && passage.segmentIds.length)"
              class="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl bg-purple-500/10 border border-purple-500/25"
            >
              <div class="flex items-center gap-2.5">
                <button
                  v-if="playingKey !== `passage:${passage.id}`"
                  type="button"
                  class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold disabled:opacity-40"
                  :disabled="getPlaysLeft(`passage:${passage.id}`, getMaxPlays({ toeicPart: group.toeicPart })) <= 0"
                  @click="playListeningPassage(passage, group.toeicPart)"
                >
                  <Volume2 class="w-4 h-4" />
                  {{ isZh ? '播放本段听力' : 'Play Listening Audio' }}
                </button>
                <button
                  v-else
                  type="button"
                  class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  @click="stopPlayback"
                >
                  <Square class="w-3.5 h-3.5" />
                  {{ isZh ? '停止播放' : 'Stop' }}
                </button>
                <span class="text-xs font-medium text-purple-800 dark:text-purple-200">
                  {{ passage.title || 'Listening Material' }}
                </span>
              </div>

              <span
                v-if="isExamActiveLocked"
                class="text-xs font-medium text-purple-700 dark:text-purple-300"
              >
                {{ t.toeic.audioPlaysLeft }}:
                {{ getPlaysLeft(`passage:${passage.id}`, getMaxPlays({ toeicPart: group.toeicPart })) }}
              </span>
            </div>

            <PassageRenderer
              :passage="passage"
              :target-words="course.targetWords"
              :course-record="courseRecord"
              :show-translation="!isExamActiveLocked && (showTranslation || examSubmitted)"
              :highlight-words="!isExamActiveLocked"
              :hide-transcript-text="
                passage.format === 'listening-script' && (isExamActiveLocked || (!showTranscript && !examSubmitted))
              "
              @select-word="emit('selectWord', $event)"
              @zoom-image="emit('zoomImage', $event)"
            />
          </div>
        </div>

        <!-- Questions within Group -->
        <div class="space-y-5 divide-y divide-slate-200/70 dark:divide-slate-800">
          <div
            v-for="quiz in group.quizzes"
            :key="quiz.id"
            class="pt-4 first:pt-0 space-y-3.5"
          >
            <!-- Photograph / Image (Part 1 or visual question) -->
            <MediaImage
              v-if="quiz.image"
              :asset="quiz.image"
              :course-record="courseRecord"
              aspect-class="aspect-[16/9] max-w-xl"
              zoomable
              @zoom="emit('zoomImage', $event)"
            />

            <!-- Per-Question Audio Player (Part 1 / Part 2 / standalone listening) -->
            <div
              v-if="quiz.audio || quiz.audioTextEn || quiz.toeicPart === 1 || quiz.toeicPart === 2"
              class="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20"
            >
              <div class="flex items-center gap-2">
                <button
                  v-if="playingKey !== `quiz:${quiz.id}`"
                  type="button"
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-40"
                  :disabled="getPlaysLeft(`quiz:${quiz.id}`, getMaxPlays(quiz)) <= 0"
                  @click="playQuizAudio(quiz)"
                >
                  <Volume2 class="w-4 h-4" />
                  {{ isZh ? '播放题目音频' : 'Play Question Audio' }}
                </button>
                <button
                  v-else
                  type="button"
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  @click="stopPlayback"
                >
                  <Square class="w-3.5 h-3.5" />
                  {{ isZh ? '停止' : 'Stop' }}
                </button>
                <span v-if="isExamActiveLocked" class="text-xs text-indigo-700 dark:text-indigo-300">
                  {{ t.toeic.audioPlaysLeft }}: {{ getPlaysLeft(`quiz:${quiz.id}`, getMaxPlays(quiz)) }}
                </span>
              </div>

              <p
                v-if="quiz.audioTextEn && !isExamActiveLocked && (showTranscript || examSubmitted)"
                class="w-full text-xs text-slate-600 dark:text-slate-300 pt-2 border-t border-indigo-500/15"
              >
                <strong class="text-indigo-600 dark:text-indigo-400">Audio Script:</strong>
                {{ quiz.audioTextEn }}
              </p>
            </div>

            <!-- Question Stem -->
            <div class="space-y-1">
              <p class="text-sm sm:text-base font-medium text-slate-900 dark:text-white leading-relaxed">
                <WordHighlighter
                  :text="quiz.question"
                  :target-words="course.targetWords"
                  :highlight="!isExamActiveLocked"
                  @select-word="emit('selectWord', $event)"
                />
              </p>
              <p
                v-if="quiz.questionZh && !isExamActiveLocked && (showTranslation || examSubmitted)"
                class="text-xs text-slate-500 dark:text-slate-400"
              >
                {{ quiz.questionZh }}
              </p>
            </div>

            <!-- Options -->
            <div class="grid grid-cols-1 gap-2">
              <button
                v-for="(opt, oIdx) in quiz.options || []"
                :key="opt.id"
                type="button"
                :disabled="examSubmitted"
                class="flex items-start gap-3 p-3 rounded-xl border text-left transition-all"
                :class="{
                  'border-indigo-500 bg-indigo-500/10 ring-1 ring-indigo-500':
                    answers[quiz.id] === opt.id && !shouldRevealQuestion(quiz.id),
                  'border-emerald-500 bg-emerald-500/10':
                    shouldRevealQuestion(quiz.id) && String(quiz.correctAnswer) === opt.id,
                  'border-rose-500 bg-rose-500/10':
                    shouldRevealQuestion(quiz.id) &&
                    answers[quiz.id] === opt.id &&
                    String(quiz.correctAnswer) !== opt.id,
                  'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/70':
                    answers[quiz.id] !== opt.id &&
                    !(shouldRevealQuestion(quiz.id) && String(quiz.correctAnswer) === opt.id)
                }"
                @click="answers[quiz.id] = opt.id"
              >
                <span
                  class="w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0 mt-0.5"
                  :class="
                    answers[quiz.id] === opt.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  "
                >
                  {{ String.fromCharCode(65 + oIdx) }}
                </span>

                <div class="flex-1 min-w-0">
                  <!-- In Formal Exam Mode for Part 1 & Part 2, hide option text if audio-driven? Keep option text visible when Part 3-7; for Part 1-2 in exam mode hide option text so user listens! -->
                  <div
                    v-if="isExamActiveLocked && (quiz.toeicPart === 1 || quiz.toeicPart === 2) && (quiz.audio || quiz.audioTextEn)"
                    class="text-sm text-slate-500 dark:text-slate-400 italic"
                  >
                    {{ isZh ? `选项 ${String.fromCharCode(65 + oIdx)}（请听音频作答）` : `Option ${String.fromCharCode(65 + oIdx)} (Listen to audio)` }}
                  </div>
                  <template v-else>
                    <div class="text-sm text-slate-900 dark:text-slate-100">
                      <WordHighlighter
                        :text="opt.textEn"
                        :target-words="course.targetWords"
                        :highlight="!isExamActiveLocked"
                        @select-word="emit('selectWord', $event)"
                      />
                    </div>
                    <div
                      v-if="opt.textZh && !isExamActiveLocked && (showTranslation || examSubmitted)"
                      class="text-xs text-slate-500 dark:text-slate-400 mt-0.5"
                    >
                      {{ opt.textZh }}
                    </div>
                  </template>
                </div>

                <CheckCircle2
                  v-if="shouldRevealQuestion(quiz.id) && String(quiz.correctAnswer) === opt.id"
                  class="w-5 h-5 text-emerald-500 shrink-0"
                />
                <XCircle
                  v-else-if="shouldRevealQuestion(quiz.id) && answers[quiz.id] === opt.id && String(quiz.correctAnswer) !== opt.id"
                  class="w-5 h-5 text-rose-500 shrink-0"
                />
              </button>
            </div>

            <!-- Study Mode Per-Question Check Button -->
            <div v-if="mode === 'study'" class="flex items-center gap-2">
              <button
                type="button"
                class="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white transition-colors"
                @click="checkedStudyIds[quiz.id] = !checkedStudyIds[quiz.id]"
              >
                {{ checkedStudyIds[quiz.id] ? (isZh ? '隐藏解析' : 'Hide Explanation') : t.toeic.checkAnswer }}
              </button>
            </div>

            <!-- Detailed Explanation -->
            <div
              v-if="shouldRevealQuestion(quiz.id)"
              class="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 space-y-2 text-xs sm:text-sm"
            >
              <div class="flex items-center gap-2 font-semibold">
                <CheckCircle2 v-if="isQuestionCorrect(quiz)" class="w-4 h-4 text-emerald-500" />
                <AlertCircle v-else class="w-4 h-4 text-rose-500" />
                <span :class="isQuestionCorrect(quiz) ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'">
                  {{
                    isQuestionCorrect(quiz)
                      ? isZh
                        ? '回答正确'
                        : 'Correct'
                      : isZh
                        ? `回答有误 · 正确答案：${quiz.correctAnswer}`
                        : `Incorrect · Correct Answer: ${quiz.correctAnswer}`
                  }}
                </span>
              </div>

              <p class="text-slate-700 dark:text-slate-200 leading-relaxed">{{ quiz.explanationEn }}</p>
              <p class="text-slate-600 dark:text-slate-400 leading-relaxed">{{ quiz.explanationZh }}</p>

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
        </div>
      </div>

      <!-- Bottom Submit Button for Study/Exam -->
      <div v-if="!examSubmitted" class="flex justify-end">
        <button
          type="button"
          class="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm shadow-md"
          @click="submitExam"
        >
          {{ mode === 'exam' ? t.toeic.submitExam : t.quiz.submitAll }}
        </button>
      </div>
    </div>
  </div>
</template>
