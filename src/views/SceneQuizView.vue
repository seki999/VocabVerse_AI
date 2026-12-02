<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowLeft, BookOpen, Play } from 'lucide-vue-next'
import type { TargetWord } from '@/types'
import { useCoursesStore } from '@/stores/courses'
import { useSettingsStore } from '@/stores/settings'
import { getSceneTypeLabel, isToeicScene } from '@/utils/format'
import ToeicExamRunner from '@/components/quiz/ToeicExamRunner.vue'
import QuizRunner from '@/components/quiz/QuizRunner.vue'
import WordInspectorModal from '@/components/common/WordInspectorModal.vue'
import ImageLightbox from '@/components/common/ImageLightbox.vue'

const props = defineProps<{
  courseId: string
  sceneId: string
}>()

const coursesStore = useCoursesStore()
const settingsStore = useSettingsStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const record = computed(() => coursesStore.getCourseRecord(props.courseId))
const course = computed(() => record.value?.course)
const scene = computed(() => course.value?.scenes.find((s) => s.id === props.sceneId))

const inspectedWord = ref<{ word: TargetWord; surfaceForm: string } | null>(null)
const lightbox = ref<{ open: boolean; src: string; alt: string; caption?: string }>({
  open: false,
  src: '',
  alt: ''
})

function handleSelectWord(payload: { wordId: string; surfaceForm: string }) {
  const word = course.value?.targetWords.find((w) => w.id === payload.wordId)
  if (!word) return
  inspectedWord.value = { word, surfaceForm: payload.surfaceForm }
}
</script>

<template>
  <div v-if="!course || !scene || !record" class="py-16 text-center text-slate-500">
    {{ isZh ? '未找到指定场景。' : 'Scene not found.' }}
  </div>

  <div v-else class="max-w-5xl mx-auto space-y-6">
    <!-- Top Bar -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3 min-w-0">
        <router-link
          :to="`/courses/${course.courseId}`"
          class="p-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ArrowLeft class="w-4 h-4" />
        </router-link>
        <div class="min-w-0">
          <div class="flex items-center gap-2 text-xs">
            <span
              class="px-2 py-0.5 rounded font-semibold"
              :class="
                isToeicScene(scene)
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
              "
            >
              {{ getSceneTypeLabel(scene, settingsStore.settings.locale) }}
            </span>
            <span class="text-slate-500 truncate">{{ isZh ? course.titleZh : course.title }}</span>
          </div>
          <h1 class="text-lg sm:text-xl font-bold text-slate-900 dark:text-white truncate">
            {{ isZh ? scene.titleZh : scene.title }}
          </h1>
        </div>
      </div>

      <div v-if="scene.segments.length > 0" class="flex items-center gap-2">
        <router-link
          :to="`/courses/${course.courseId}/scenes/${scene.id}/play`"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Play class="w-3.5 h-3.5" />
          {{ t.courseDetail.playScene }}
        </router-link>
        <router-link
          :to="`/courses/${course.courseId}/scenes/${scene.id}/read`"
          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <BookOpen class="w-3.5 h-3.5" />
          {{ t.courseDetail.readScene }}
        </router-link>
      </div>
    </div>

    <!-- Dedicated TOEIC Mock Exam Runner vs General Quiz Runner -->
    <ToeicExamRunner
      v-if="isToeicScene(scene)"
      :course="course"
      :course-record="record"
      :scene="scene"
      @select-word="handleSelectWord"
      @zoom-image="lightbox = { open: true, src: $event.src, alt: $event.alt, caption: $event.caption }"
    />

    <QuizRunner
      v-else
      :course="course"
      :course-record="record"
      :scene="scene"
      @select-word="handleSelectWord"
      @zoom-image="lightbox = { open: true, src: $event.src, alt: $event.alt, caption: $event.caption }"
    />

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
