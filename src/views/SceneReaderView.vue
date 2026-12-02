<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  ArrowLeft,
  Bookmark,
  Columns2,
  Highlighter,
  Play,
  Rows2,
  Volume2,
  ClipboardList
} from 'lucide-vue-next'
import type { ImageAsset, Segment, TargetWord } from '@/types'
import { useCoursesStore } from '@/stores/courses'
import { useLearningStore } from '@/stores/learning'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'
import { audioEngine } from '@/services/audioEngine'
import { resolveAudioUrl } from '@/services/assetResolver'
import { getSceneTypeLabel, isToeicScene } from '@/utils/format'
import MediaImage from '@/components/common/MediaImage.vue'
import ImageLightbox from '@/components/common/ImageLightbox.vue'
import WordHighlighter from '@/components/common/WordHighlighter.vue'
import WordInspectorModal from '@/components/common/WordInspectorModal.vue'

const props = defineProps<{
  courseId: string
  sceneId: string
}>()

const route = useRoute()
const coursesStore = useCoursesStore()
const learningStore = useLearningStore()
const vocabStore = useVocabularyStore()
const settingsStore = useSettingsStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const record = computed(() => coursesStore.getCourseRecord(props.courseId))
const course = computed(() => record.value?.course)
const scene = computed(() => course.value?.scenes.find((s) => s.id === props.sceneId))

const layoutMode = ref<'single' | 'dual'>('dual')
const showZh = ref(true)
const highlightWords = ref(true)
const speakingSegId = ref<string | null>(null)
const readProgress = ref(0)

const inspectedWord = ref<{ word: TargetWord; surfaceForm: string } | null>(null)
const lightbox = ref<{ open: boolean; src: string; alt: string; caption?: string }>({
  open: false,
  src: '',
  alt: ''
})

// Group segments by paragraphIndex so each paragraph shows its associated illustration cleanly
const paragraphGroups = computed(() => {
  if (!scene.value) return []
  const map = new Map<number, { paragraphIndex: number; image: ImageAsset | null; segments: Segment[] }>()
  for (const [idx, seg] of scene.value.segments.entries()) {
    const pIdx = seg.paragraphIndex ?? idx
    if (!map.has(pIdx)) {
      map.set(pIdx, { paragraphIndex: pIdx, image: seg.image || null, segments: [] })
    }
    const group = map.get(pIdx)!
    if (!group.image && seg.image) group.image = seg.image
    group.segments.push(seg)
  }
  return Array.from(map.values()).sort((a, b) => a.paragraphIndex - b.paragraphIndex)
})

async function speakSegment(seg: Segment) {
  if (!scene.value || !course.value) return
  speakingSegId.value = seg.id
  const speaker = scene.value.speakers.find((sp) => sp.id === seg.speakerId)
  const audioUrl = await resolveAudioUrl(seg.audio, record.value)

  // Track exposure passively
  const lemmas = seg.targetWordIds
    .map((id) => course.value!.targetWords.find((w) => w.id === id)?.lemma)
    .filter((l): l is string => Boolean(l))
  if (lemmas.length) {
    void vocabStore.recordExposure(lemmas)
  }

  const res = await audioEngine.play({
    audioUrl,
    textEn: seg.textEn,
    textZh: seg.textZh,
    accent: speaker?.accent || settingsStore.settings.preferredAccent,
    gender: speaker?.gender,
    voiceHint: speaker?.voiceHint,
    preferredEnglishVoiceUri: settingsStore.settings.preferredEnglishVoiceUri,
    rate: settingsStore.settings.defaultPlaybackRate,
    volume: settingsStore.settings.defaultVolume,
    languageMode: 'en-only',
    onEnd: () => {
      if (speakingSegId.value === seg.id) speakingSegId.value = null
    },
    onError: (msg) => {
      speakingSegId.value = null
      toast.warning(msg)
    }
  })

  if (!res.started && res.warning) {
    speakingSegId.value = null
    toast.warning(res.warning)
  }
}

async function toggleBookmark(seg: Segment) {
  if (!course.value || !scene.value) return
  const saved = await learningStore.toggleSavedSentence({
    courseId: course.value.courseId,
    courseTitle: course.value.title,
    sceneId: scene.value.id,
    sceneTitle: scene.value.title,
    segmentId: seg.id,
    textEn: seg.textEn,
    textZh: seg.textZh
  })
  toast.success(saved ? (isZh.value ? '已收藏例句' : 'Sentence saved') : (isZh.value ? '已取消收藏' : 'Removed'))
}

function handleSelectWord(payload: { wordId: string; surfaceForm: string }) {
  const word = course.value?.targetWords.find((w) => w.id === payload.wordId)
  if (!word) return
  inspectedWord.value = { word, surfaceForm: payload.surfaceForm }
}

function handleScroll() {
  if (!course.value || !scene.value) return
  const doc = document.documentElement
  const scrollable = doc.scrollHeight - window.innerHeight
  const pct = scrollable > 0 ? Math.min(100, Math.round((window.scrollY / scrollable) * 100)) : 100
  readProgress.value = pct
  void learningStore.saveReadingProgress(
    course.value.courseId,
    scene.value.id,
    pct,
    scene.value.segments.length
  )
}

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  if (course.value && scene.value) {
    void learningStore.savePlaybackPosition({
      courseId: course.value.courseId,
      sceneId: scene.value.id,
      segmentId: scene.value.segments[0]?.id || '',
      segmentIndex: 0,
      mode: 'reader'
    })
  }
  const targetSegId = typeof route.query.segment === 'string' ? route.query.segment : null
  if (targetSegId) {
    setTimeout(() => {
      document.getElementById(`reader-seg-${targetSegId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }, 150)
  }
})

onUnmounted(() => {
  audioEngine.stop()
  window.removeEventListener('scroll', handleScroll)
})
</script>

<template>
  <div v-if="!course || !scene || !record" class="py-16 text-center text-slate-500">
    {{ isZh ? '未找到指定场景。' : 'Scene not found.' }}
  </div>

  <div v-else class="max-w-5xl mx-auto space-y-6">
    <!-- Sticky Reader Toolbar -->
    <div
      class="sticky top-16 z-20 p-3.5 rounded-2xl bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border border-slate-200 dark:border-slate-800 shadow-xs flex flex-wrap items-center justify-between gap-3"
    >
      <div class="flex items-center gap-2.5 min-w-0">
        <router-link
          :to="`/courses/${course.courseId}`"
          class="p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ArrowLeft class="w-4 h-4" />
        </router-link>
        <div class="min-w-0">
          <div class="text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
            {{ getSceneTypeLabel(scene, settingsStore.settings.locale) }} · {{ t.reader.readingProgress }} {{ readProgress }}%
          </div>
          <h1 class="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate">
            {{ isZh ? scene.titleZh : scene.title }}
          </h1>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs">
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
          @click="layoutMode = layoutMode === 'single' ? 'dual' : 'single'"
        >
          <Columns2 v-if="layoutMode === 'single'" class="w-3.5 h-3.5" />
          <Rows2 v-else class="w-3.5 h-3.5" />
          {{ layoutMode === 'single' ? t.reader.dualColumn : t.reader.singleColumn }}
        </button>

        <button
          type="button"
          class="px-3 py-1.5 rounded-lg border transition-colors"
          :class="
            showZh
              ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          "
          @click="showZh = !showZh"
        >
          {{ showZh ? t.reader.hideZh : t.reader.showZh }}
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border transition-colors"
          :class="
            highlightWords
              ? 'bg-indigo-500/15 border-indigo-500/40 text-indigo-700 dark:text-indigo-300'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          "
          @click="highlightWords = !highlightWords"
        >
          <Highlighter class="w-3.5 h-3.5" />
          {{ t.reader.highlightWords }}
        </button>

        <router-link
          :to="`/courses/${course.courseId}/scenes/${scene.id}/play`"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold"
        >
          <Play class="w-3.5 h-3.5 fill-current" />
          {{ t.courseDetail.playScene }}
        </router-link>

        <router-link
          v-if="scene.quizzes.length > 0 || isToeicScene(scene)"
          :to="`/courses/${course.courseId}/scenes/${scene.id}/quiz`"
          class="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
        >
          <ClipboardList class="w-3.5 h-3.5" />
          {{ isToeicScene(scene) ? t.courseDetail.toeicScene : t.courseDetail.quizScene }}
        </router-link>
      </div>
    </div>

    <!-- Cover & Scene Intro -->
    <header class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
      <MediaImage
        v-if="scene.coverImage"
        :asset="scene.coverImage"
        :course-record="record"
        :placeholder-title="scene.title"
        aspect-class="aspect-[21/9] rounded-none border-0 border-b"
        zoomable
        @zoom="lightbox = { open: true, src: $event.src, alt: $event.alt, caption: $event.caption }"
      />
      <div class="p-6 space-y-2">
        <h2 class="text-2xl font-bold text-slate-900 dark:text-white">{{ scene.title }}</h2>
        <p class="text-base text-slate-500 dark:text-slate-400">{{ scene.titleZh }}</p>
        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed pt-1">
          {{ scene.description }}
        </p>
        <p class="text-xs text-indigo-600 dark:text-indigo-400 pt-1">
          {{ isZh ? '提示：点击高亮目标单词可查看音标、语境释义、搭配与跨场景例句；点击喇叭可朗读该句。' : 'Tip: Click any highlighted word for definitions, collocations & cross-scene examples; click the speaker icon to listen.' }}
        </p>
      </div>
    </header>

    <!-- Paragraph-by-Paragraph Reading Content -->
    <article
      v-for="group in paragraphGroups"
      :key="group.paragraphIndex"
      class="p-5 sm:p-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5"
    >
      <MediaImage
        v-if="group.image"
        :asset="group.image"
        :course-record="record"
        aspect-class="aspect-[16/9] max-h-80"
        zoomable
        @zoom="lightbox = { open: true, src: $event.src, alt: $event.alt, caption: $event.caption }"
      />

      <div class="space-y-4">
        <div
          v-for="seg in group.segments"
          :id="`reader-seg-${seg.id}`"
          :key="seg.id"
          class="group rounded-xl p-3.5 transition-colors border"
          :class="
            speakingSegId === seg.id
              ? 'bg-indigo-50/80 dark:bg-indigo-950/35 border-indigo-400/60'
              : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/45'
          "
        >
          <div class="flex items-center justify-between gap-2 mb-1.5">
            <span class="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
              {{ scene.speakers.find((sp) => sp.id === seg.speakerId)?.name || 'Narrator' }}
            </span>

            <div class="flex items-center gap-1">
              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-slate-500 hover:text-indigo-600 hover:bg-indigo-500/10 transition-colors"
                :title="t.reader.speakSentence"
                @click="speakSegment(seg)"
              >
                <Volume2 class="w-3.5 h-3.5" />
                <span class="hidden sm:inline">{{ t.reader.speakSentence }}</span>
              </button>

              <button
                type="button"
                class="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs transition-colors"
                :class="
                  learningStore.isSentenceSaved(course.courseId, scene.id, seg.id)
                    ? 'text-amber-500 bg-amber-500/10'
                    : 'text-slate-500 hover:text-amber-500 hover:bg-amber-500/10'
                "
                @click="toggleBookmark(seg)"
              >
                <Bookmark
                  class="w-3.5 h-3.5"
                  :class="{ 'fill-current': learningStore.isSentenceSaved(course.courseId, scene.id, seg.id) }"
                />
                <span class="hidden sm:inline">
                  {{ learningStore.isSentenceSaved(course.courseId, scene.id, seg.id) ? t.reader.bookmarked : t.reader.bookmarkSentence }}
                </span>
              </button>
            </div>
          </div>

          <div
            class="grid gap-4"
            :class="layoutMode === 'dual' && showZh ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'"
          >
            <p class="text-base text-slate-900 dark:text-slate-100 leading-8">
              <WordHighlighter
                :text="seg.textEn"
                :target-words="course.targetWords"
                :highlight="highlightWords"
                @select-word="handleSelectWord"
              />
            </p>
            <p
              v-if="showZh"
              class="text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 leading-7"
              :class="{ 'md:border-l md:border-slate-200 dark:md:border-slate-800 md:pl-4': layoutMode === 'dual' }"
            >
              {{ seg.textZh }}
            </p>
          </div>
        </div>
      </div>
    </article>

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
