<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudDownload,
  Grid3x3,
  Layers,
  Play,
  Volume2
} from 'lucide-vue-next'
import type { TargetWord } from '@/types'
import { useCoursesStore } from '@/stores/courses'
import { useLearningStore } from '@/stores/learning'
import { useSettingsStore } from '@/stores/settings'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useToastStore } from '@/stores/toast'
import { audioEngine } from '@/services/audioEngine'
import { cacheCourseForOffline } from '@/services/backupService'
import { formatDuration, formatPercent, getSceneTypeLabel, isToeicScene } from '@/utils/format'
import MediaImage from '@/components/common/MediaImage.vue'
import CoverageMatrix from '@/components/coverage/CoverageMatrix.vue'
import WordInspectorModal from '@/components/common/WordInspectorModal.vue'

const props = defineProps<{
  courseId: string
}>()

const route = useRoute()
const coursesStore = useCoursesStore()
const learningStore = useLearningStore()
const settingsStore = useSettingsStore()
const vocabStore = useVocabularyStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const activeTab = ref<'scenes' | 'coverage' | 'words'>(
  route.query.tab === 'coverage'
    ? 'coverage'
    : route.query.tab === 'words'
      ? 'words'
      : 'scenes'
)
const cachingOffline = ref(false)
const inspectedWord = ref<TargetWord | null>(null)

const record = computed(() => coursesStore.getCourseRecord(props.courseId))
const course = computed(() => record.value?.course)
const coverage = computed(() => coursesStore.getCoverage(props.courseId))

async function handleCacheOffline() {
  if (!record.value) return
  cachingOffline.value = true
  try {
    const res = await cacheCourseForOffline(record.value)
    toast.success(
      isZh.value
        ? `已缓存 ${res.cachedUrls} 个课程资源文件供离线学习`
        : `Cached ${res.cachedUrls} course resource(s) for offline study`
    )
  } catch {
    toast.warning(isZh.value ? '当前环境不支持离线缓存 API' : 'Offline Cache API is unavailable here')
  } finally {
    cachingOffline.value = false
  }
}

async function speakWord(lemma: string) {
  const res = await audioEngine.speakQuick(
    lemma,
    settingsStore.settings.preferredAccent,
    settingsStore.settings.defaultPlaybackRate,
    settingsStore.settings.defaultVolume,
    settingsStore.settings.preferredEnglishVoiceUri
  )
  if (!res.started && res.warning) {
    toast.warning(res.warning)
  }
}
</script>

<template>
  <div v-if="!course || !record" class="py-16 text-center space-y-4">
    <p class="text-slate-500">{{ isZh ? '未找到该课程。' : 'Course not found.' }}</p>
    <router-link to="/courses" class="inline-flex items-center gap-2 text-indigo-600 font-semibold text-sm">
      <ArrowLeft class="w-4 h-4" />
      {{ t.courseDetail.backToCourses }}
    </router-link>
  </div>

  <div v-else class="space-y-6">
    <!-- Breadcrumb -->
    <div class="flex items-center justify-between gap-3 flex-wrap">
      <router-link
        to="/courses"
        class="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400"
      >
        <ArrowLeft class="w-4 h-4" />
        {{ t.courseDetail.backToCourses }}
      </router-link>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
        :disabled="cachingOffline"
        @click="handleCacheOffline"
      >
        <CloudDownload class="w-3.5 h-3.5 text-indigo-500" />
        {{
          cachingOffline
            ? isZh
              ? '正在缓存...'
              : 'Caching...'
            : record.offlineCached
              ? isZh
                ? '已离线缓存'
                : 'Cached Offline'
              : isZh
                ? '缓存本课程以离线学习'
                : 'Cache for Offline Study'
        }}
      </button>
    </div>

    <!-- Course Hero Header -->
    <section
      class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden grid grid-cols-1 lg:grid-cols-3"
    >
      <MediaImage
        :asset="course.coverImage"
        :course-record="record"
        :placeholder-title="course.title"
        aspect-class="aspect-[16/10] lg:aspect-auto lg:h-full rounded-none border-0"
      />
      <div class="lg:col-span-2 p-6 space-y-4">
        <div class="flex flex-wrap items-center gap-2 text-xs">
          <span class="px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold">
            {{ course.difficulty.label }}
          </span>
          <span v-if="course.difficulty.cefr" class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            CEFR {{ course.difficulty.cefr }}
          </span>
          <span class="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-semibold">
            {{ t.courses.coverageRate }}: {{ formatPercent(coverage?.overallCoverageRate) }}
          </span>
        </div>

        <div>
          <h1 class="text-2xl font-bold text-slate-900 dark:text-white">
            {{ isZh ? course.titleZh : course.title }}
          </h1>
          <p class="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {{ isZh ? course.title : course.titleZh }}
          </p>
        </div>

        <p class="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {{ course.description }}
        </p>

        <div class="flex flex-wrap gap-4 pt-2 text-xs text-slate-500 dark:text-slate-400">
          <span class="inline-flex items-center gap-1.5">
            <Layers class="w-4 h-4 text-indigo-500" />
            {{ course.scenes.length }} {{ t.courses.scenesCount }}
          </span>
          <span class="inline-flex items-center gap-1.5">
            <BookOpen class="w-4 h-4 text-cyan-500" />
            {{ course.targetWords.length }} {{ t.courses.wordsCount }}
          </span>
          <span class="inline-flex items-center gap-1.5">
            <Clock class="w-4 h-4 text-amber-500" />
            {{ formatDuration(course.estimatedDurationSeconds, settingsStore.settings.locale) }}
          </span>
        </div>
      </div>
    </section>

    <!-- Navigation Tabs -->
    <div class="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-1 overflow-x-auto">
      <button
        type="button"
        class="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap"
        :class="
          activeTab === 'scenes'
            ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
        "
        @click="activeTab = 'scenes'"
      >
        <Layers class="w-4 h-4" />
        {{ t.courseDetail.scenesTab }} ({{ course.scenes.length }})
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap"
        :class="
          activeTab === 'coverage'
            ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
        "
        @click="activeTab = 'coverage'"
      >
        <Grid3x3 class="w-4 h-4" />
        {{ t.courseDetail.coverageTab }}
      </button>

      <button
        type="button"
        class="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold border-b-2 transition-colors whitespace-nowrap"
        :class="
          activeTab === 'words'
            ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
            : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
        "
        @click="activeTab = 'words'"
      >
        <BookOpen class="w-4 h-4" />
        {{ t.courseDetail.wordsTab }} ({{ course.targetWords.length }})
      </button>
    </div>

    <!-- Tab 1: Multi-Scene Grid (Dynamic scene types from course JSON!) -->
    <section v-if="activeTab === 'scenes'" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      <article
        v-for="(scene, idx) in course.scenes"
        :key="scene.id"
        class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col justify-between shadow-xs hover:border-indigo-500/50 transition-all"
      >
        <div>
          <div class="relative">
            <MediaImage
              :asset="scene.coverImage"
              :course-record="record"
              :placeholder-title="scene.title"
              aspect-class="aspect-[16/9] rounded-none border-0 border-b"
            />
            <span
              class="absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[11px] font-semibold backdrop-blur-md"
              :class="
                isToeicScene(scene)
                  ? 'bg-rose-600/90 text-white'
                  : 'bg-slate-900/75 text-white'
              "
            >
              #{{ idx + 1 }} · {{ getSceneTypeLabel(scene, settingsStore.settings.locale) }}
            </span>

            <span
              v-if="learningStore.getSceneProgress(course.courseId, scene.id)?.completed"
              class="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500 text-white"
            >
              <CheckCircle2 class="w-3 h-3" />
              {{ t.courseDetail.completed }}
            </span>
          </div>

          <div class="p-5 space-y-2.5">
            <div>
              <h2 class="text-base font-bold text-slate-900 dark:text-white leading-snug">
                {{ isZh ? scene.titleZh : scene.title }}
              </h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                {{ isZh ? scene.title : scene.titleZh }}
              </p>
            </div>

            <p class="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {{ isZh && scene.descriptionZh ? scene.descriptionZh : scene.description }}
            </p>

            <!-- Scene metrics grid -->
            <div class="grid grid-cols-2 gap-2 pt-2 text-[11px] text-slate-500 dark:text-slate-400">
              <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <span>{{ t.courseDetail.sceneCoverage }}</span>
                <strong class="text-emerald-600 dark:text-emerald-400">
                  {{ formatPercent(coverage?.byScene[scene.id]?.coverageRate) }}
                </strong>
              </div>
              <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <span>{{ t.courseDetail.duration }}</span>
                <strong class="text-slate-800 dark:text-slate-200">
                  {{ formatDuration(scene.estimatedDurationSeconds, settingsStore.settings.locale) }}
                </strong>
              </div>
              <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <span>{{ t.courseDetail.targetWords }}</span>
                <strong class="text-slate-800 dark:text-slate-200">
                  {{ coverage?.byScene[scene.id]?.coveredWordIds.length ?? scene.targetWordIds.length }}/{{ course.targetWords.length }}
                </strong>
              </div>
              <div class="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <span>{{ t.courseDetail.quizAccuracy }}</span>
                <strong class="text-indigo-600 dark:text-indigo-400">
                  {{
                    formatPercent(
                      isToeicScene(scene)
                        ? learningStore.getSceneProgress(course.courseId, scene.id)?.bestToeicAccuracy
                        : learningStore.getSceneProgress(course.courseId, scene.id)?.bestQuizAccuracy
                    )
                  }}
                </strong>
              </div>
            </div>
          </div>
        </div>

        <!-- Scene Entry Actions -->
        <div class="px-5 pb-5 pt-2 flex flex-wrap items-center gap-2">
          <router-link
            v-if="scene.segments.length > 0"
            :to="`/courses/${course.courseId}/scenes/${scene.id}/play`"
            class="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
          >
            <Play class="w-3.5 h-3.5 fill-current" />
            {{ t.courseDetail.playScene }}
          </router-link>

          <router-link
            v-if="scene.segments.length > 0"
            :to="`/courses/${course.courseId}/scenes/${scene.id}/read`"
            class="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
          >
            <BookOpen class="w-3.5 h-3.5" />
            {{ t.courseDetail.readScene }}
          </router-link>

          <router-link
            v-if="scene.quizzes.length > 0 || isToeicScene(scene)"
            :to="`/courses/${course.courseId}/scenes/${scene.id}/quiz`"
            class="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-xs font-semibold transition-colors"
            :class="
              isToeicScene(scene)
                ? 'flex-1 bg-rose-600 hover:bg-rose-500 text-white'
                : 'border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
            "
          >
            <ClipboardList class="w-3.5 h-3.5" />
            {{ isToeicScene(scene) ? t.courseDetail.toeicScene : t.courseDetail.quizScene }}
          </router-link>
        </div>
      </article>
    </section>

    <!-- Tab 2: Vocabulary Coverage Matrix -->
    <CoverageMatrix
      v-else-if="activeTab === 'coverage' && coverage"
      :course="course"
      :report="coverage"
    />

    <!-- Tab 3: Target Words Directory -->
    <section v-else-if="activeTab === 'words'" class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
      <div
        v-for="word in course.targetWords"
        :key="word.id"
        class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/50 transition-colors flex flex-col justify-between gap-2.5 cursor-pointer"
        @click="inspectedWord = word"
      >
        <div class="flex items-start justify-between gap-2">
          <div>
            <div class="flex items-center gap-2">
              <span class="text-base font-bold text-slate-900 dark:text-white">{{ word.lemma }}</span>
              <span class="text-xs font-mono text-indigo-600 dark:text-indigo-400">{{ word.phonetic }}</span>
            </div>
            <div class="text-xs text-slate-600 dark:text-slate-300 mt-1">
              <span class="font-medium text-slate-400 mr-1">{{ word.partOfSpeech }}</span>
              {{ word.meanings.map((m) => m.zh).join('；') }}
            </div>
          </div>

          <button
            type="button"
            class="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-indigo-600 hover:text-white transition-colors shrink-0"
            :aria-label="`Pronounce ${word.lemma}`"
            @click.stop="speakWord(word.lemma)"
          >
            <Volume2 class="w-4 h-4" />
          </button>
        </div>

        <div class="flex items-center justify-between text-[11px] pt-2 border-t border-slate-100 dark:border-slate-800">
          <span class="text-slate-500">
            {{ isZh ? '覆盖场景' : 'Scenes' }}: {{ coverage?.byWord[word.id]?.coveredSceneCount ?? 0 }}/{{ course.scenes.length }}
          </span>
          <span class="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
            {{ t.mastery[vocabStore.getByLemma(word.lemma)?.masteryStatus || 'unlearned'] }}
          </span>
        </div>
      </div>
    </section>

    <WordInspectorModal
      :open="Boolean(inspectedWord)"
      :word="inspectedWord"
      :course="course"
      @close="inspectedWord = null"
    />
  </div>
</template>
