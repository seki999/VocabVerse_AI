<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AlertTriangle,
  ArrowLeft,
  Bookmark,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Keyboard,
  Maximize,
  Minimize,
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Subtitles,
  Volume2,
  VolumeX
} from 'lucide-vue-next'
import type {
  AudioLanguageMode,
  ImageAsset,
  LoopMode,
  Segment,
  TargetWord
} from '@/types'
import { useCoursesStore } from '@/stores/courses'
import { useLearningStore } from '@/stores/learning'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'
import { audioEngine } from '@/services/audioEngine'
import { resolveAudioUrl } from '@/services/assetResolver'
import { formatClock, getSceneTypeLabel, isToeicScene } from '@/utils/format'
import MediaImage from '@/components/common/MediaImage.vue'
import ImageLightbox from '@/components/common/ImageLightbox.vue'
import WordHighlighter from '@/components/common/WordHighlighter.vue'
import WordInspectorModal from '@/components/common/WordInspectorModal.vue'

const props = defineProps<{
  courseId: string
  sceneId: string
}>()

const route = useRoute()
const router = useRouter()
const coursesStore = useCoursesStore()
const learningStore = useLearningStore()
const vocabStore = useVocabularyStore()
const settingsStore = useSettingsStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const record = computed(() => coursesStore.getCourseRecord(props.courseId))
const course = computed(() => record.value?.course)
const sceneIndex = computed(() => course.value?.scenes.findIndex((s) => s.id === props.sceneId) ?? -1)
const scene = computed(() => (sceneIndex.value >= 0 ? course.value?.scenes[sceneIndex.value] : undefined))
const segments = computed(() => scene.value?.segments || [])

// Player state
const currentIndex = ref(0)
const isPlaying = ref(false)
const activeAudioSource = ref<'audio-file' | 'web-speech' | 'none'>('none')
const speechWarning = ref<string | null>(null)

const playbackRate = ref(settingsStore.settings.defaultPlaybackRate)
const volume = ref(settingsStore.settings.defaultVolume)
const loopMode = ref<LoopMode>('off')
const audioLangMode = ref<AudioLanguageMode>(settingsStore.settings.audioLanguageMode)
const showEnSub = ref(
  settingsStore.settings.defaultSubtitleMode === 'bilingual' ||
    settingsStore.settings.defaultSubtitleMode === 'en'
)
const showZhSub = ref(
  settingsStore.settings.defaultSubtitleMode === 'bilingual' ||
    settingsStore.settings.defaultSubtitleMode === 'zh'
)
const subtitleFontSize = ref(settingsStore.settings.subtitleFontSize)
const autoScroll = ref(settingsStore.settings.autoScrollSubtitles)
const isFullscreen = ref(false)
const showFullscreenTranscript = ref(false)
const showTranscript = computed(() => !isFullscreen.value || showFullscreenTranscript.value)
const showShortcutsModal = ref(false)

// Inspector & Lightbox
const inspectedWord = ref<{ word: TargetWord; surfaceForm: string } | null>(null)
const lightbox = ref<{ open: boolean; src: string; alt: string; caption?: string }>({
  open: false,
  src: '',
  alt: ''
})

const playerStageRef = ref<HTMLElement | null>(null)
const transcriptRefs = ref<Record<string, HTMLElement | null>>({})

const currentSegment = computed<Segment | undefined>(() => segments.value[currentIndex.value])

const currentSpeaker = computed(() => {
  if (!currentSegment.value?.speakerId || !scene.value) return null
  return scene.value.speakers.find((sp) => sp.id === currentSegment.value!.speakerId) || null
})

// Synced visual: active segment image -> latest earlier segment image in same paragraph -> scene cover -> course cover
const currentVisualAsset = computed<ImageAsset | null>(() => {
  if (!scene.value) return null
  const seg = currentSegment.value
  if (seg?.image) return seg.image
  // Look backwards for the most recent image in the current paragraph or earlier
  for (let i = currentIndex.value - 1; i >= 0; i--) {
    if (segments.value[i]?.image) return segments.value[i].image!
  }
  return scene.value.coverImage || course.value?.coverImage || null
})

const estimatedPlaybackSeconds = computed(() => {
  const speakerRates = new Map(scene.value?.speakers.map((speaker) => [speaker.id, speaker.rate ?? 1]))
  return Math.round(segments.value.reduce((total, segment) => {
    const speakerRate = segment.speakerId ? speakerRates.get(segment.speakerId) ?? 1 : 1
    const rate = Math.min(2, Math.max(0.5, playbackRate.value * speakerRate))
    const audioDuration = typeof segment.audio === 'object' ? segment.audio?.durationSeconds : undefined
    const englishSeconds = audioDuration && audioDuration > 0 ? audioDuration : segment.durationSeconds
    // Browser speech does not report a duration before playback.
    const hanCount = segment.textZh?.match(/\p{Script=Han}/gu)?.length ?? 0
    const otherWords = segment.textZh?.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length ?? 0
    const chineseSeconds = hanCount * 60 / 240 + otherWords * 60 / 150
    const seconds = (audioLangMode.value === 'zh-only' ? 0 : englishSeconds)
      + (audioLangMode.value === 'en-only' ? 0 : chineseSeconds)
    return total + seconds / rate
  }, 0))
})

const progressPercent = computed(() => {
  if (!segments.value.length) return 0
  return Math.round(((currentIndex.value + 1) / segments.value.length) * 100)
})

const prevScene = computed(() =>
  course.value && sceneIndex.value > 0 ? course.value.scenes[sceneIndex.value - 1] : null
)
const nextScene = computed(() =>
  course.value && sceneIndex.value >= 0 && sceneIndex.value < course.value.scenes.length - 1
    ? course.value.scenes[sceneIndex.value + 1]
    : null
)

function getParagraphOf(idx: number): number {
  const seg = segments.value[idx]
  if (!seg) return 0
  return seg.paragraphIndex ?? idx
}

function setSubtitlePreset(mode: 'bilingual' | 'en' | 'zh' | 'hidden') {
  showEnSub.value = mode === 'bilingual' || mode === 'en'
  showZhSub.value = mode === 'bilingual' || mode === 'zh'
  void settingsStore.updateSettings({ defaultSubtitleMode: mode })
}

const currentSubtitleMode = computed<'bilingual' | 'en' | 'zh' | 'hidden'>(() => {
  if (showEnSub.value && showZhSub.value) return 'bilingual'
  if (showEnSub.value) return 'en'
  if (showZhSub.value) return 'zh'
  return 'hidden'
})

function cycleSubtitleMode() {
  const order: Array<'bilingual' | 'en' | 'zh' | 'hidden'> = ['bilingual', 'en', 'zh', 'hidden']
  const next = order[(order.indexOf(currentSubtitleMode.value) + 1) % order.length]
  setSubtitlePreset(next)
}

function cycleLoopMode() {
  const order: LoopMode[] = ['off', 'segment', 'paragraph', 'scene', 'course']
  loopMode.value = order[(order.indexOf(loopMode.value) + 1) % order.length]
}

const loopModeLabel = computed(() => {
  const map: Record<LoopMode, string> = {
    off: t.value.player.loopOff,
    segment: t.value.player.loopSegment,
    paragraph: t.value.player.loopParagraph,
    scene: t.value.player.loopScene,
    course: t.value.player.loopCourse
  }
  return map[loopMode.value]
})

function savePlayerPosition(idx: number) {
  const seg = segments.value[idx]
  if (!course.value || !scene.value || !seg) return
  return learningStore.savePlaybackPosition({
    courseId: course.value.courseId,
    sceneId: scene.value.id,
    segmentId: seg.id,
    segmentIndex: idx,
    mode: 'player'
  })
}

async function persistPositionAndExposure(idx: number) {
  if (!course.value || !scene.value || !segments.value[idx]) return
  const seg = segments.value[idx]
  await savePlayerPosition(idx)
  await learningStore.markSegmentStudied(
    course.value.courseId,
    scene.value.id,
    seg.id,
    idx,
    segments.value.length,
    Math.max(3, Math.round(seg.durationSeconds))
  )

  // Passive exposure only (never marks word mastered!)
  if (seg.targetWordIds.length) {
    const lemmas = seg.targetWordIds
      .map((id) => course.value!.targetWords.find((w) => w.id === id)?.lemma)
      .filter((l): l is string => Boolean(l))
    if (lemmas.length) {
      await vocabStore.recordExposure(lemmas)
    }
  }
}

function scrollActiveIntoView() {
  if (!autoScroll.value || !currentSegment.value) return
  void nextTick(() => {
    const el = transcriptRefs.value[currentSegment.value!.id]
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  })
}

async function playIndex(idx: number) {
  if (!scene.value || !course.value || idx < 0 || idx >= segments.value.length) return
  currentIndex.value = idx
  scrollActiveIntoView()
  speechWarning.value = null

  const seg = segments.value[idx]
  const speaker = scene.value.speakers.find((sp) => sp.id === seg.speakerId)
  const languageMode = audioLangMode.value
  const audioUrl = languageMode === 'zh-only' ? null : await resolveAudioUrl(seg.audio, record.value)
  if (languageMode !== audioLangMode.value) return

  isPlaying.value = true
  void persistPositionAndExposure(idx)

  const res = await audioEngine.play({
    audioUrl,
    textEn: seg.textEn,
    textZh: seg.textZh,
    accent: speaker?.accent || settingsStore.settings.preferredAccent,
    gender: speaker?.gender,
    voiceHint: speaker?.voiceHint,
    preferredEnglishVoiceUri: settingsStore.settings.preferredEnglishVoiceUri,
    preferredChineseVoiceUri: settingsStore.settings.preferredChineseVoiceUri,
    rate: playbackRate.value * (speaker?.rate ?? 1),
    pitch: speaker?.pitch ?? 1.0,
    volume: volume.value,
    languageMode,
    onStart: (source) => {
      activeAudioSource.value = source
    },
    onEnd: () => {
      handleSegmentFinished()
    },
    onError: (msg) => {
      speechWarning.value = msg
      isPlaying.value = false
    }
  })

  if (languageMode !== audioLangMode.value) return

  if (res.warning) {
    speechWarning.value = res.warning
  }
  if (!res.started) {
    isPlaying.value = false
    activeAudioSource.value = 'none'
  }
}

watch(audioLangMode, () => {
  if (isPlaying.value) void playIndex(currentIndex.value)
})

function handleSegmentFinished() {
  if (!isPlaying.value || !course.value || !scene.value) return

  if (loopMode.value === 'segment') {
    void playIndex(currentIndex.value)
    return
  }

  if (loopMode.value === 'paragraph') {
    const curPara = getParagraphOf(currentIndex.value)
    const nextIdx = currentIndex.value + 1
    if (nextIdx < segments.value.length && getParagraphOf(nextIdx) === curPara) {
      void playIndex(nextIdx)
    } else {
      // Loop back to first segment of current paragraph
      const firstOfPara = segments.value.findIndex((_, i) => getParagraphOf(i) === curPara)
      void playIndex(firstOfPara >= 0 ? firstOfPara : currentIndex.value)
    }
    return
  }

  // Advance to next segment
  if (currentIndex.value + 1 < segments.value.length) {
    void playIndex(currentIndex.value + 1)
    return
  }

  // End of scene reached
  if (loopMode.value === 'scene') {
    void playIndex(0)
    return
  }

  if (loopMode.value === 'course') {
    // Move to next playable scene (or wrap to first playable scene)
    const playableScenes = course.value.scenes.filter((s) => s.segments.length > 0)
    if (playableScenes.length > 0) {
      const pos = playableScenes.findIndex((s) => s.id === scene.value!.id)
      const nextTarget = playableScenes[(pos + 1) % playableScenes.length]
      if (nextTarget.id === scene.value.id) {
        void playIndex(0)
      } else {
        void router.push({
          name: 'scene-player',
          params: { courseId: course.value.courseId, sceneId: nextTarget.id },
          query: { autoplay: '1' }
        })
      }
      return
    }
  }

  isPlaying.value = false
  currentIndex.value = 0
  scrollActiveIntoView()
  void savePlayerPosition(0)
}

function togglePlayPause() {
  if (!segments.value.length) return
  if (isPlaying.value) {
    audioEngine.stop()
    isPlaying.value = false
  } else {
    void playIndex(currentIndex.value)
  }
}

function goPrevSegment() {
  if (currentIndex.value > 0) {
    if (isPlaying.value) void playIndex(currentIndex.value - 1)
    else {
      currentIndex.value--
      scrollActiveIntoView()
    }
  }
}

function goNextSegment() {
  if (currentIndex.value < segments.value.length - 1) {
    if (isPlaying.value) void playIndex(currentIndex.value + 1)
    else {
      currentIndex.value++
      scrollActiveIntoView()
    }
  }
}

function goPrevParagraph() {
  const curPara = getParagraphOf(currentIndex.value)
  const firstOfCur = segments.value.findIndex((_, i) => getParagraphOf(i) === curPara)
  let target = 0
  if (currentIndex.value > firstOfCur && firstOfCur >= 0) {
    target = firstOfCur
  } else if (firstOfCur > 0) {
    const prevPara = getParagraphOf(firstOfCur - 1)
    target = segments.value.findIndex((_, i) => getParagraphOf(i) === prevPara)
  }
  if (target >= 0) {
    if (isPlaying.value) void playIndex(target)
    else {
      currentIndex.value = target
      scrollActiveIntoView()
    }
  }
}

function goNextParagraph() {
  const curPara = getParagraphOf(currentIndex.value)
  const target = segments.value.findIndex((_, i) => i > currentIndex.value && getParagraphOf(i) !== curPara)
  if (target >= 0) {
    if (isPlaying.value) void playIndex(target)
    else {
      currentIndex.value = target
      scrollActiveIntoView()
    }
  }
}

function onProgressClick(e: MouseEvent) {
  const bar = e.currentTarget as HTMLElement
  const rect = bar.getBoundingClientRect()
  const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width))
  const targetIdx = Math.min(segments.value.length - 1, Math.floor(ratio * segments.value.length))
  if (isPlaying.value) void playIndex(targetIdx)
  else {
    currentIndex.value = targetIdx
    scrollActiveIntoView()
  }
}

function goToScene(targetSceneId: string) {
  audioEngine.stop()
  isPlaying.value = false
  void router.push({
    name: 'scene-player',
    params: { courseId: props.courseId, sceneId: targetSceneId }
  })
}

async function toggleBookmarkCurrent() {
  if (!course.value || !scene.value || !currentSegment.value) return
  const saved = await learningStore.toggleSavedSentence({
    courseId: course.value.courseId,
    courseTitle: course.value.title,
    sceneId: scene.value.id,
    sceneTitle: scene.value.title,
    segmentId: currentSegment.value.id,
    textEn: currentSegment.value.textEn,
    textZh: currentSegment.value.textZh
  })
  toast.success(saved ? (isZh.value ? '已收藏例句' : 'Sentence bookmarked') : (isZh.value ? '已取消收藏' : 'Removed bookmark'))
}

function handleSelectWord(payload: { wordId: string; surfaceForm: string }) {
  const word = course.value?.targetWords.find((w) => w.id === payload.wordId)
  if (!word) return
  if (isPlaying.value) {
    audioEngine.stop()
    isPlaying.value = false
  }
  inspectedWord.value = { word, surfaceForm: payload.surfaceForm }
}

async function toggleFullscreen() {
  if (!playerStageRef.value) return
  try {
    if (!document.fullscreenElement) {
      await playerStageRef.value.requestFullscreen()
    } else {
      await document.exitFullscreen()
    }
  } catch {
    toast.info(isZh.value ? '当前浏览器不允许自动全屏' : 'Fullscreen unavailable in this context')
  }
}

function onFullscreenChange() {
  isFullscreen.value = Boolean(playerStageRef.value && document.fullscreenElement === playerStageRef.value)
  showFullscreenTranscript.value = false
}

function onKeydown(e: KeyboardEvent) {
  const tag = (e.target as HTMLElement)?.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return

  if (e.code === 'Space') {
    e.preventDefault()
    togglePlayPause()
  } else if (e.code === 'ArrowRight' && e.shiftKey) {
    e.preventDefault()
    goNextParagraph()
  } else if (e.code === 'ArrowLeft' && e.shiftKey) {
    e.preventDefault()
    goPrevParagraph()
  } else if (e.code === 'ArrowRight') {
    e.preventDefault()
    goNextSegment()
  } else if (e.code === 'ArrowLeft') {
    e.preventDefault()
    goPrevSegment()
  } else if (e.key.toLowerCase() === 'l') {
    cycleLoopMode()
  } else if (e.key.toLowerCase() === 's') {
    cycleSubtitleMode()
  } else if (e.key.toLowerCase() === 'f') {
    void toggleFullscreen()
  } else if (e.key.toLowerCase() === 'b') {
    void toggleBookmarkCurrent()
  }
}

function syncInitialSegment() {
  if (!scene.value) return
  const querySegId = typeof route.query.segment === 'string' ? route.query.segment : null
  if (querySegId) {
    const idx = segments.value.findIndex((s) => s.id === querySegId)
    if (idx >= 0) {
      currentIndex.value = idx
      return
    }
  }
  const position = learningStore.playbackPositions[props.courseId]
  const savedIndex = position?.sceneId === props.sceneId && position.mode === 'player'
    ? position.segmentIndex
    : learningStore.getSceneProgress(props.courseId, props.sceneId)?.lastSegmentIndex
  currentIndex.value = savedIndex !== undefined && savedIndex >= 0 && savedIndex < segments.value.length
    ? savedIndex
    : 0
}

watch(
  () => [props.courseId, props.sceneId, route.query.segment],
  () => {
    audioEngine.stop()
    isPlaying.value = false
    syncInitialSegment()
    if (route.query.autoplay === '1' && segments.value.length > 0) {
      void playIndex(currentIndex.value)
    }
  },
  { immediate: true }
)

watch(playbackRate, (v) => {
  void settingsStore.updateSettings({ defaultPlaybackRate: v })
})

watch(volume, (v) => {
  void settingsStore.updateSettings({ defaultVolume: v })
})

watch(subtitleFontSize, (v) => {
  void settingsStore.updateSettings({ subtitleFontSize: v })
})

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('fullscreenchange', onFullscreenChange)
})

onUnmounted(() => {
  audioEngine.stop()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('fullscreenchange', onFullscreenChange)
})
</script>

<template>
  <div v-if="!course || !scene || !record" class="py-16 text-center text-slate-500">
    {{ isZh ? '未找到指定场景。' : 'Scene not found.' }}
  </div>

  <div v-else ref="playerStageRef" class="space-y-4 bg-slate-50 dark:bg-slate-950" :class="{ 'p-4 sm:p-6 overflow-y-auto': isFullscreen }">
    <!-- Top Bar -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <router-link
          :to="`/courses/${course.courseId}`"
          class="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          aria-label="Back to course"
        >
          <ArrowLeft class="w-4 h-4" />
        </router-link>
        <div class="min-w-0">
          <div class="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span class="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold">
              {{ getSceneTypeLabel(scene, settingsStore.settings.locale) }}
            </span>
            <span class="truncate">{{ isZh ? course.titleZh : course.title }}</span>
          </div>
          <h1 class="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate">
            {{ isZh ? scene.titleZh : scene.title }}
          </h1>
        </div>
      </div>

      <!-- Mode Switch Links -->
      <div class="flex flex-wrap items-center justify-end gap-2">
        <router-link
          :to="`/courses/${course.courseId}/scenes/${scene.id}/read`"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <BookOpen class="w-3.5 h-3.5" />
          {{ t.courseDetail.readScene }}
        </router-link>

        <router-link
          v-if="scene.quizzes.length > 0 || isToeicScene(scene)"
          :to="`/courses/${course.courseId}/scenes/${scene.id}/quiz`"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
        >
          <ClipboardList class="w-3.5 h-3.5" />
          {{ isToeicScene(scene) ? t.courseDetail.toeicScene : t.courseDetail.quizScene }}
        </router-link>

        <button
          type="button"
          class="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          :title="t.player.shortcuts"
          @click="showShortcutsModal = !showShortcutsModal"
        >
          <Keyboard class="w-4 h-4" />
        </button>

        <button
          v-if="isFullscreen"
          type="button"
          class="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
          aria-controls="scene-transcript"
          :aria-expanded="showTranscript"
          @click="showFullscreenTranscript = !showFullscreenTranscript"
        >
          {{ showTranscript ? t.player.hideSceneTranscript : t.player.showSceneTranscript }}
        </button>

        <button
          type="button"
          class="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
          :title="t.player.fullscreen"
          @click="toggleFullscreen"
        >
          <Minimize v-if="isFullscreen" class="w-4 h-4" />
          <Maximize v-else class="w-4 h-4" />
        </button>
      </div>
    </div>

    <!-- Browser Speech Warning (honest, never pretends playback succeeded) -->
    <div
      v-if="speechWarning"
      class="flex items-start gap-2.5 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-xs sm:text-sm"
    >
      <AlertTriangle class="w-4 h-4 shrink-0 text-amber-500 mt-0.5" />
      <span>{{ speechWarning }}</span>
    </div>

    <!-- Keyboard Shortcuts Helper -->
    <div
      v-if="showShortcutsModal"
      class="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs flex flex-wrap gap-x-5 gap-y-1.5 text-slate-600 dark:text-slate-300"
    >
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Space</kbd> {{ t.player.play }}/{{ t.player.pause }}</span>
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">← / →</kbd> {{ t.player.prevSegment }}/{{ t.player.nextSegment }}</span>
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">Shift + ← / →</kbd> {{ t.player.prevParagraph }}/{{ t.player.nextParagraph }}</span>
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">L</kbd> {{ isZh ? '切换循环模式' : 'Cycle Loop' }}</span>
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">S</kbd> {{ isZh ? '切换字幕' : 'Cycle Subtitles' }}</span>
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">B</kbd> {{ isZh ? '收藏例句' : 'Bookmark' }}</span>
      <span><kbd class="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono">F</kbd> {{ t.player.fullscreen }}</span>
    </div>

    <!-- Main Cinema Stage + Synced Transcript -->
    <div class="grid grid-cols-1 gap-5 items-start" :class="{ 'lg:grid-cols-12': showTranscript }">
      <!-- Left: Large Visual Stage + Active Subtitle + Controls -->
      <div class="min-w-0 space-y-4" :class="{ 'lg:col-span-8': showTranscript }">
        <div
          class="rounded-2xl overflow-hidden bg-slate-900 border border-slate-800 shadow-xl flex flex-col"
        >
          <!-- Large Scene/Paragraph Illustration -->
          <div class="relative">
            <MediaImage
              :asset="currentVisualAsset"
              :course-record="record"
              :placeholder-title="scene.title"
              :aspect-class="showTranscript
                ? 'aspect-[16/9] rounded-none border-0'
                : 'aspect-[16/9] w-full max-h-[70dvh] rounded-none border-0'"
              zoomable
              @zoom="lightbox = { open: true, src: $event.src, alt: $event.alt, caption: $event.caption }"
            />

            <!-- Speaker & Source pill -->
            <div class="absolute top-3 left-3 flex items-center gap-2">
              <span
                v-if="currentSpeaker"
                class="px-2.5 py-1 rounded-lg bg-slate-950/75 text-white text-xs font-semibold backdrop-blur-md"
              >
                {{ currentSpeaker.name }}
                <span v-if="currentSpeaker.accent" class="opacity-70 ml-1">({{ currentSpeaker.accent }})</span>
              </span>
              <span
                v-if="activeAudioSource !== 'none'"
                class="px-2 py-1 rounded-lg bg-indigo-600/80 text-white text-[11px] font-medium backdrop-blur-md"
              >
                {{ activeAudioSource === 'audio-file' ? t.player.audioSourceFile : t.player.audioSourceTts }}
              </span>
            </div>
          </div>

          <!-- Dedicated Crisp Subtitle Display Area -->
          <div
            v-if="currentSegment && (showEnSub || showZhSub)"
            class="px-5 sm:px-8 py-5 bg-slate-950/95 border-t border-slate-800/80 space-y-2 min-h-[116px] flex flex-col justify-center"
          >
            <p
              v-if="showEnSub"
              class="text-slate-50 leading-relaxed font-medium tracking-wide"
              :style="{ fontSize: `${subtitleFontSize}px` }"
            >
              <WordHighlighter
                :text="currentSegment.textEn"
                :target-words="course.targetWords"
                @select-word="handleSelectWord"
              />
            </p>
            <p
              v-if="showZhSub"
              class="text-slate-300/90 leading-relaxed"
              :style="{ fontSize: `${Math.max(13, subtitleFontSize - 4)}px` }"
            >
              {{ currentSegment.textZh }}
            </p>
          </div>
          <div
            v-else-if="currentSegment"
            class="px-6 py-6 bg-slate-950/95 border-t border-slate-800/80 text-center text-xs text-slate-400"
          >
            {{ isZh ? '字幕已隐藏（盲听模式）' : 'Subtitles hidden (Listening-only mode)' }}
          </div>

          <!-- Progress Bar & Transport Controls -->
          <div class="p-4 sm:p-5 bg-slate-900 border-t border-slate-800 space-y-4 text-slate-100">
            <!-- Clickable Seek Bar -->
            <div class="space-y-1.5">
              <div
                class="h-2.5 rounded-full bg-slate-800 overflow-hidden cursor-pointer group"
                role="progressbar"
                :aria-valuenow="progressPercent"
                aria-valuemin="0"
                aria-valuemax="100"
                @click="onProgressClick"
              >
                <div
                  class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-400 transition-all duration-300"
                  :style="{ width: `${progressPercent}%` }"
                />
              </div>
              <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-slate-400">
                <span>
                  {{ isZh ? `第 ${currentIndex + 1} / ${segments.length} 句` : `Line ${currentIndex + 1} / ${segments.length}` }}
                  · P{{ getParagraphOf(currentIndex) + 1 }}
                </span>
                <span class="flex items-center gap-3 tabular-nums">
                  <span>{{ isZh ? '预计播放时长' : 'Estimated duration' }} {{ formatClock(estimatedPlaybackSeconds) }}</span>
                  <span>{{ progressPercent }}%</span>
                </span>
              </div>
            </div>

            <!-- Primary Transport Row -->
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  class="p-2 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-35"
                  :disabled="!prevScene"
                  :title="t.player.prevScene"
                  @click="prevScene && goToScene(prevScene.id)"
                >
                  <SkipBack class="w-4 h-4" />
                </button>

                <button
                  type="button"
                  class="px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-300 text-xs font-medium"
                  :title="t.player.prevParagraph"
                  @click="goPrevParagraph"
                >
                  ¶←
                </button>

                <button
                  type="button"
                  class="p-2 rounded-lg hover:bg-slate-800 text-slate-200 disabled:opacity-35"
                  :disabled="currentIndex <= 0"
                  :title="t.player.prevSegment"
                  @click="goPrevSegment"
                >
                  <ChevronLeft class="w-5 h-5" />
                </button>

                <button
                  type="button"
                  class="w-11 h-11 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow-lg shadow-indigo-600/30 transition-transform active:scale-95"
                  :aria-label="isPlaying ? t.player.pause : t.player.play"
                  @click="togglePlayPause"
                >
                  <Pause v-if="isPlaying" class="w-5 h-5 fill-current" />
                  <Play v-else class="w-5 h-5 fill-current ml-0.5" />
                </button>

                <button
                  type="button"
                  class="p-2 rounded-lg hover:bg-slate-800 text-slate-200 disabled:opacity-35"
                  :disabled="currentIndex >= segments.length - 1"
                  :title="t.player.nextSegment"
                  @click="goNextSegment"
                >
                  <ChevronRight class="w-5 h-5" />
                </button>

                <button
                  type="button"
                  class="px-2 py-1.5 rounded-lg hover:bg-slate-800 text-slate-300 text-xs font-medium"
                  :title="t.player.nextParagraph"
                  @click="goNextParagraph"
                >
                  ¶→
                </button>

                <button
                  type="button"
                  class="p-2 rounded-lg hover:bg-slate-800 text-slate-300 disabled:opacity-35"
                  :disabled="!nextScene"
                  :title="t.player.nextScene"
                  @click="nextScene && goToScene(nextScene.id)"
                >
                  <SkipForward class="w-4 h-4" />
                </button>
              </div>

              <!-- Secondary Controls: Loop, Speed, Volume, Audio Mode, Bookmark -->
              <div class="flex flex-wrap items-center gap-2 text-xs">
                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border transition-colors"
                  :class="
                    loopMode !== 'off'
                      ? 'border-indigo-400/60 bg-indigo-500/20 text-indigo-200'
                      : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  "
                  @click="cycleLoopMode"
                >
                  <Repeat class="w-3.5 h-3.5" />
                  <span>{{ loopModeLabel }}</span>
                </button>

                <select
                  v-model.number="playbackRate"
                  aria-label="Playback speed"
                  class="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100"
                >
                  <option :value="0.5">0.5x</option>
                  <option :value="0.75">0.75x</option>
                  <option :value="0.9">0.9x</option>
                  <option :value="1.0">1.0x</option>
                  <option :value="1.25">1.25x</option>
                  <option :value="1.5">1.5x</option>
                  <option :value="1.75">1.75x</option>
                  <option :value="2.0">2.0x</option>
                </select>

                <select
                  v-model="audioLangMode"
                  :aria-label="t.player.audioLanguage"
                  class="px-2 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-slate-100"
                >
                  <option value="en-only">{{ t.player.audioEnOnly }}</option>
                  <option value="en-then-zh">{{ t.player.audioEnZh }}</option>
                  <option value="zh-only">{{ t.player.audioZhOnly }}</option>
                </select>

                <div class="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-800/80">
                  <VolumeX v-if="volume === 0" class="w-3.5 h-3.5 text-slate-400" />
                  <Volume2 v-else class="w-3.5 h-3.5 text-slate-300" />
                  <input
                    v-model.number="volume"
                    type="range"
                    min="0"
                    max="1"
                    step="0.05"
                    aria-label="Volume"
                    class="w-16 accent-indigo-500"
                  />
                </div>

                <button
                  v-if="currentSegment"
                  type="button"
                  class="p-2 rounded-lg border border-slate-700 hover:bg-slate-800"
                  :class="
                    learningStore.isSentenceSaved(course.courseId, scene.id, currentSegment.id)
                      ? 'text-amber-400 border-amber-500/40'
                      : 'text-slate-300'
                  "
                  :title="t.reader.bookmarkSentence"
                  @click="toggleBookmarkCurrent"
                >
                  <Bookmark
                    class="w-4 h-4"
                    :class="{
                      'fill-current': learningStore.isSentenceSaved(course.courseId, scene.id, currentSegment.id)
                    }"
                  />
                </button>
              </div>
            </div>

            <!-- Subtitle Control Row -->
            <div class="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex flex-wrap items-center gap-1.5">
                <Subtitles class="w-4 h-4 text-slate-400 mr-1" />
                <button
                  v-for="preset in [
                    { id: 'bilingual', label: t.player.subBilingual },
                    { id: 'en', label: t.player.subEn },
                    { id: 'zh', label: t.player.subZh },
                    { id: 'hidden', label: t.player.subHidden }
                  ] as const"
                  :key="preset.id"
                  type="button"
                  class="px-2.5 py-1 rounded-md font-medium transition-colors"
                  :class="
                    currentSubtitleMode === preset.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  "
                  @click="setSubtitlePreset(preset.id)"
                >
                  {{ preset.label }}
                </button>

                <span class="mx-1 text-slate-700">|</span>

                <button
                  type="button"
                  class="px-2 py-1 rounded-md border text-[11px]"
                  :class="showEnSub ? 'border-cyan-500/50 text-cyan-300' : 'border-slate-700 text-slate-500'"
                  @click="showEnSub = !showEnSub"
                >
                  EN {{ showEnSub ? 'ON' : 'OFF' }}
                </button>
                <button
                  type="button"
                  class="px-2 py-1 rounded-md border text-[11px]"
                  :class="showZhSub ? 'border-cyan-500/50 text-cyan-300' : 'border-slate-700 text-slate-500'"
                  @click="showZhSub = !showZhSub"
                >
                  ZH {{ showZhSub ? 'ON' : 'OFF' }}
                </button>
              </div>

              <div class="flex items-center gap-2">
                <span class="text-slate-400">A</span>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700"
                  @click="subtitleFontSize = Math.max(14, subtitleFontSize - 2)"
                >
                  -
                </button>
                <span class="w-8 text-center text-slate-300">{{ subtitleFontSize }}</span>
                <button
                  type="button"
                  class="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700"
                  @click="subtitleFontSize = Math.min(30, subtitleFontSize + 2)"
                >
                  +
                </button>

                <label class="inline-flex items-center gap-1.5 ml-2 text-slate-300 cursor-pointer">
                  <input v-model="autoScroll" type="checkbox" class="accent-indigo-500 rounded" />
                  <span>{{ t.player.autoScroll }}</span>
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Right: Interactive Synced Transcript List -->
      <aside
        v-show="showTranscript"
        id="scene-transcript"
        class="lg:col-span-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col max-h-[75vh] overflow-hidden"
      >
        <div class="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 class="text-sm font-bold text-slate-900 dark:text-white">{{ t.player.transcript }}</h2>
          <span class="text-xs text-slate-400">{{ segments.length }} {{ isZh ? '句' : 'lines' }}</span>
        </div>

        <div class="flex-1 overflow-y-auto p-3 space-y-2">
          <div
            v-for="(seg, idx) in segments"
            :key="seg.id"
            :ref="(el) => (transcriptRefs[seg.id] = el as HTMLElement | null)"
            class="p-3 rounded-xl border transition-all cursor-pointer"
            :class="
              idx === currentIndex
                ? 'bg-indigo-50 dark:bg-indigo-500/15 border-indigo-400 dark:border-indigo-500/60 shadow-xs'
                : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
            "
            @click="playIndex(idx)"
          >
            <div class="flex items-center justify-between gap-2 text-[11px] mb-1">
              <span class="font-semibold text-indigo-600 dark:text-indigo-400">
                {{ scene.speakers.find((sp) => sp.id === seg.speakerId)?.name || 'Narrator' }}
              </span>
              <span class="text-slate-400">#{{ idx + 1 }}</span>
            </div>

            <div class="flex items-start gap-3">
              <MediaImage
                v-if="seg.image"
                :asset="seg.image"
                :course-record="record"
                aspect-class="aspect-video w-20 sm:w-24 shrink-0 rounded-lg"
              />
              <div class="min-w-0 flex-1">
                <p v-if="showEnSub" class="text-sm text-slate-900 dark:text-slate-100 leading-relaxed">
                  <WordHighlighter
                    :text="seg.textEn"
                    :target-words="course.targetWords"
                    @select-word="handleSelectWord"
                  />
                </p>
                <p v-if="showZhSub" class="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  {{ seg.textZh }}
                </p>
                <p v-if="!showEnSub && !showZhSub" class="text-xs italic text-slate-400">
                  {{ isZh ? '点击播放此句' : 'Click to play line' }}
                </p>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </div>

    <WordInspectorModal
      :open="Boolean(inspectedWord)"
      :word="inspectedWord?.word || null"
      :surface-form="inspectedWord?.surfaceForm"
      :course="course"
      :current-scene="scene"
      @close="inspectedWord = null"
    />

    <ImageLightbox
      :open="lightbox.open"
      :src="lightbox.src"
      :alt="lightbox.alt"
      :caption="lightbox.caption"
      @close="lightbox.open = false"
    />
  </div>
</template>
