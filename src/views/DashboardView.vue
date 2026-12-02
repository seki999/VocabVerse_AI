<script setup lang="ts">
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import {
  ArrowRight,
  Award,
  BookOpen,
  Brain,
  CheckCircle2,
  Clock,
  Flame,
  Play,
  Sparkles,
  Target
} from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { useCoursesStore } from '@/stores/courses'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useLearningStore } from '@/stores/learning'
import { formatDuration, formatPercent, getLocalDateKey } from '@/utils/format'
import MediaImage from '@/components/common/MediaImage.vue'

const router = useRouter()
const settingsStore = useSettingsStore()
const coursesStore = useCoursesStore()
const vocabStore = useVocabularyStore()
const learningStore = useLearningStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const completedCoursesCount = computed(() =>
  coursesStore.coursesList.filter(
    (rec) => learningStore.getCourseProgressPercent(rec.courseId, rec.course.scenes.length) >= 0.99
  ).length
)

const recentCourses = computed(() => coursesStore.coursesList.slice(0, 4))

const continueTarget = computed(() => {
  const last = learningStore.lastPlaybackPosition
  if (last && coursesStore.getCourseRecord(last.courseId)) {
    const rec = coursesStore.getCourseRecord(last.courseId)!
    const scene = rec.course.scenes.find((s) => s.id === last.sceneId)
    return {
      hasLast: true,
      courseId: last.courseId,
      courseTitle: isZh.value ? rec.course.titleZh : rec.course.title,
      sceneId: last.sceneId,
      sceneTitle: scene ? (isZh.value ? scene.titleZh : scene.title) : '',
      segmentId: last.segmentId,
      mode: last.mode
    }
  }
  const first = coursesStore.coursesList[0]
  if (first && first.course.scenes[0]) {
    return {
      hasLast: false,
      courseId: first.courseId,
      courseTitle: isZh.value ? first.course.titleZh : first.course.title,
      sceneId: first.course.scenes[0].id,
      sceneTitle: isZh.value ? first.course.scenes[0].titleZh : first.course.scenes[0].title,
      segmentId: first.course.scenes[0].segments[0]?.id || '',
      mode: 'player' as const
    }
  }
  return null
})

function handleContinue() {
  const target = continueTarget.value
  if (!target) {
    void router.push('/courses')
    return
  }
  const routeName =
    target.mode === 'reader'
      ? 'scene-reader'
      : target.mode === 'quiz' || target.mode === 'toeic'
        ? 'scene-quiz'
        : 'scene-player'
  void router.push({
    name: routeName,
    params: { courseId: target.courseId, sceneId: target.sceneId },
    query: target.segmentId ? { segment: target.segmentId } : undefined
  })
}

// 12-week (84 days) study activity calendar
const calendarDays = computed(() => {
  const days: Array<{ date: string; seconds: number; level: 0 | 1 | 2 | 3 | 4 }> = []
  const today = new Date()
  for (let i = 83; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)
    const key = getLocalDateKey(d)
    const log = learningStore.dailyLogs[key]
    const secs = log?.studySeconds || 0
    const acts = (log?.segmentsCompleted || 0) + (log?.reviewsCompleted || 0) + (log?.quizzesCompleted || 0)
    let level: 0 | 1 | 2 | 3 | 4 = 0
    if (secs >= 1800 || acts >= 20) level = 4
    else if (secs >= 600 || acts >= 10) level = 3
    else if (secs >= 120 || acts >= 4) level = 2
    else if (secs > 0 || acts > 0) level = 1
    days.push({ date: key, seconds: secs, level })
  }
  return days
})
</script>

<template>
  <div class="space-y-8">
    <!-- Hero Section -->
    <section
      class="relative overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-slate-900 text-white p-6 sm:p-8 shadow-xl shadow-indigo-950/20"
    >
      <div class="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div class="space-y-2.5 max-w-2xl">
          <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-medium backdrop-blur-sm">
            <Sparkles class="w-3.5 h-3.5 text-amber-300" />
            <span>{{ isZh ? 'Local-First 多场景语言学习引擎' : 'Local-First Multi-Scene Learning Engine' }}</span>
          </div>
          <h1 class="text-2xl sm:text-3xl font-bold tracking-tight">
            {{ t.dashboard.welcome }}
          </h1>
          <p class="text-sm sm:text-base text-indigo-100/90">
            {{ t.dashboard.subtitle }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-3">
          <button
            v-if="continueTarget"
            type="button"
            class="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 font-semibold text-sm shadow-lg transition-all"
            @click="handleContinue"
          >
            <Play class="w-4 h-4 fill-current" />
            <span>
              {{ continueTarget.hasLast ? t.dashboard.continueLearning : t.dashboard.startDemo }}
            </span>
          </button>

          <router-link
            to="/vocabulary?tab=review"
            class="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/15 hover:bg-white/25 text-white font-medium text-sm border border-white/20 backdrop-blur-sm transition-colors"
          >
            <Brain class="w-4 h-4" />
            <span>{{ t.dashboard.reviewNow }} ({{ vocabStore.dueWords.length }})</span>
          </router-link>
        </div>
      </div>

      <div
        v-if="continueTarget"
        class="relative z-10 mt-5 pt-4 border-t border-white/15 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-indigo-100/85"
      >
        <span>{{ continueTarget.hasLast ? (isZh ? '上次位置：' : 'Last session:') : (isZh ? '推荐起点：' : 'Recommended:') }}</span>
        <span class="font-semibold text-white">{{ continueTarget.courseTitle }}</span>
        <span class="opacity-60">/</span>
        <span>{{ continueTarget.sceneTitle }}</span>
      </div>
    </section>

    <!-- Core Metrics Grid (8 KPI Cards) -->
    <section class="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.totalWordsLearned }}</span>
          <BookOpen class="w-4 h-4 text-indigo-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {{ vocabStore.learnedCount }}
          <span class="text-xs font-normal text-slate-400">/ {{ vocabStore.allWords.length }}</span>
        </div>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.completedCourses }}</span>
          <CheckCircle2 class="w-4 h-4 text-emerald-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {{ completedCoursesCount }}
          <span class="text-xs font-normal text-slate-400">/ {{ coursesStore.coursesList.length }}</span>
        </div>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.masteredWords }}</span>
          <Award class="w-4 h-4 text-amber-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-emerald-600 dark:text-emerald-400">
          {{ vocabStore.masteredCount }}
        </div>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.unmasteredWords }}</span>
          <Target class="w-4 h-4 text-rose-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {{ vocabStore.unmasteredWords.length }}
        </div>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.dueToday }}</span>
          <Brain class="w-4 h-4 text-amber-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-amber-600 dark:text-amber-400">
          {{ vocabStore.dueWords.length }}
        </div>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.totalStudyTime }}</span>
          <Clock class="w-4 h-4 text-sky-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
          {{ formatDuration(learningStore.totalStudySeconds, settingsStore.settings.locale) }}
        </div>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.toeicAccuracy }}</span>
          <Target class="w-4 h-4 text-purple-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-purple-600 dark:text-purple-400">
          {{ formatPercent(learningStore.averageToeicAccuracy) }}
        </div>
        <p class="mt-1 text-[11px] text-slate-400 leading-tight">
          {{ t.dashboard.toeicDisclaimer }}
        </p>
      </div>

      <div class="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{{ t.dashboard.streakDays }}</span>
          <Flame class="w-4 h-4 text-orange-500" />
        </div>
        <div class="mt-2 text-2xl sm:text-3xl font-bold text-orange-600 dark:text-orange-400">
          {{ learningStore.studyStreakDays }}
          <span class="text-sm font-normal text-slate-400">{{ t.dashboard.daysUnit }}</span>
        </div>
      </div>
    </section>

    <!-- Study Progress Calendar + Recent Courses -->
    <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <!-- Recent Courses -->
      <section class="lg:col-span-2 space-y-4">
        <div class="flex items-center justify-between">
          <h2 class="text-lg font-bold text-slate-900 dark:text-white">
            {{ t.dashboard.recentCourses }}
          </h2>
          <router-link
            to="/courses"
            class="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            {{ t.dashboard.viewAllCourses }}
            <ArrowRight class="w-3.5 h-3.5" />
          </router-link>
        </div>

        <div
          v-if="recentCourses.length === 0"
          class="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500"
        >
          {{ t.dashboard.noCoursesYet }}
        </div>

        <div v-else class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <router-link
            v-for="rec in recentCourses"
            :key="rec.courseId"
            :to="`/courses/${rec.courseId}`"
            class="group rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500/60 overflow-hidden transition-all shadow-xs hover:shadow-md flex flex-col"
          >
            <MediaImage
              :asset="rec.course.coverImage"
              :course-record="rec"
              :placeholder-title="rec.course.title"
              aspect-class="aspect-[16/9] rounded-none border-0 border-b"
            />
            <div class="p-4 flex-1 flex flex-col justify-between gap-3">
              <div>
                <div class="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                  <span class="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-300 font-medium">
                    {{ rec.course.difficulty.label }}
                  </span>
                  <span>
                    {{ rec.course.targetWords.length }} {{ t.courses.wordsCount }} · {{ rec.course.scenes.length }} {{ t.courses.scenesCount }}
                  </span>
                </div>
                <h3 class="mt-2 font-bold text-base text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-1">
                  {{ isZh ? rec.course.titleZh : rec.course.title }}
                </h3>
                <p class="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-1">
                  {{ rec.course.description }}
                </p>
              </div>

              <div class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="text-slate-500">{{ t.courses.progress }}</span>
                  <span class="font-semibold text-indigo-600 dark:text-indigo-400">
                    {{ formatPercent(learningStore.getCourseProgressPercent(rec.courseId, rec.course.scenes.length)) }}
                  </span>
                </div>
                <div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    class="h-full rounded-full bg-gradient-to-r from-indigo-500 to-cyan-500 transition-all"
                    :style="{
                      width: `${Math.round(learningStore.getCourseProgressPercent(rec.courseId, rec.course.scenes.length) * 100)}%`
                    }"
                  />
                </div>
              </div>
            </div>
          </router-link>
        </div>
      </section>

      <!-- Study Activity Calendar -->
      <section class="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4">
        <div class="space-y-1">
          <h2 class="text-base font-bold text-slate-900 dark:text-white">
            {{ t.dashboard.studyCalendar }}
          </h2>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            {{ isZh ? '每天学习、听读、复习或模拟测验都会自动点亮日历' : 'Daily playback, reading, reviews, and quizzes light up the grid' }}
          </p>
        </div>

        <div class="grid grid-cols-12 gap-1.5">
          <div
            v-for="day in calendarDays"
            :key="day.date"
            class="aspect-square rounded-sm transition-colors"
            :title="`${day.date}: ${formatDuration(day.seconds, settingsStore.settings.locale)}`"
            :class="{
              'bg-slate-100 dark:bg-slate-800': day.level === 0,
              'bg-indigo-200 dark:bg-indigo-900/80': day.level === 1,
              'bg-indigo-400 dark:bg-indigo-700': day.level === 2,
              'bg-indigo-500 dark:bg-indigo-500': day.level === 3,
              'bg-emerald-500 dark:bg-emerald-400': day.level === 4
            }"
          />
        </div>

        <div class="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
          <span>{{ isZh ? '12 周前' : '12 weeks ago' }}</span>
          <div class="flex items-center gap-1">
            <span>{{ isZh ? '少' : 'Less' }}</span>
            <span class="w-2.5 h-2.5 rounded-xs bg-slate-100 dark:bg-slate-800" />
            <span class="w-2.5 h-2.5 rounded-xs bg-indigo-300 dark:bg-indigo-800" />
            <span class="w-2.5 h-2.5 rounded-xs bg-indigo-500" />
            <span class="w-2.5 h-2.5 rounded-xs bg-emerald-500" />
            <span>{{ isZh ? '多' : 'More' }}</span>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>
