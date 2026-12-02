<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  Archive,
  CheckCircle2,
  Download,
  FileJson,
  Heart,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  XCircle
} from 'lucide-vue-next'
import { useCoursesStore } from '@/stores/courses'
import { useLearningStore } from '@/stores/learning'
import { useSettingsStore } from '@/stores/settings'
import { useToastStore } from '@/stores/toast'
import {
  exportCourseAsJsonBlob,
  exportCourseAsZipBlob,
  type CourseImportOutcome
} from '@/services/courseImporter'
import { formatPercent, formatShortDate } from '@/utils/format'
import MediaImage from '@/components/common/MediaImage.vue'
import type { StoredCourseRecord } from '@/types'

const coursesStore = useCoursesStore()
const learningStore = useLearningStore()
const settingsStore = useSettingsStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const searchQuery = ref('')
const sortBy = ref<'date' | 'difficulty' | 'progress'>('date')
const favoritesOnly = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
const isDragging = ref(false)
const importing = ref(false)
const syncingPresets = ref(false)
const importOutcomes = ref<CourseImportOutcome[]>([])

const filteredCourses = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  const list = coursesStore.coursesList.filter((rec) => {
    if (favoritesOnly.value && !rec.favorite) return false
    if (!q) return true
    return (
      rec.courseId.toLowerCase().includes(q) ||
      rec.course.title.toLowerCase().includes(q) ||
      rec.course.titleZh.toLowerCase().includes(q) ||
      (rec.course.metadata?.tags || []).some((tag) => tag.toLowerCase().includes(q))
    )
  })

  return [...list].sort((a, b) => {
    if (sortBy.value === 'difficulty') {
      return (b.course.difficulty.level || 0) - (a.course.difficulty.level || 0)
    }
    if (sortBy.value === 'progress') {
      const pa = learningStore.getCourseProgressPercent(a.courseId, a.course.scenes.length)
      const pb = learningStore.getCourseProgressPercent(b.courseId, b.course.scenes.length)
      return pb - pa
    }
    return b.course.updatedAt.localeCompare(a.course.updatedAt)
  })
})

function triggerFilePicker() {
  fileInput.value?.click()
}

async function handleFiles(files: FileList | File[]) {
  if (!files || files.length === 0) return
  importing.value = true
  try {
    const outcomes = await coursesStore.importFiles(files)
    importOutcomes.value = outcomes
    const okCount = outcomes.filter((o) => o.success).length
    const failCount = outcomes.length - okCount
    if (okCount > 0) {
      toast.success(
        isZh.value
          ? `成功导入/更新 ${okCount} 个课程${failCount ? `，${failCount} 个失败` : ''}`
          : `Imported/updated ${okCount} course(s)${failCount ? `, ${failCount} failed` : ''}`
      )
    } else if (failCount > 0) {
      toast.error(isZh.value ? '课程导入失败，请查看详细校验信息' : 'Course import failed. Check details below.')
    }
  } finally {
    importing.value = false
    if (fileInput.value) fileInput.value.value = ''
  }
}

function onInputChange(e: Event) {
  const target = e.target as HTMLInputElement
  if (target.files) {
    void handleFiles(target.files)
  }
}

function onDrop(e: DragEvent) {
  isDragging.value = false
  if (e.dataTransfer?.files?.length) {
    void handleFiles(e.dataTransfer.files)
  }
}

async function handleReloadPresets() {
  syncingPresets.value = true
  try {
    const { loaded, errors } = await coursesStore.syncPresetCourses()
    if (errors.length === 0) {
      toast.success(isZh.value ? `已同步 ${loaded} 个预置课程` : `Synced ${loaded} preset course(s)`)
    } else {
      toast.warning(errors[0])
    }
  } finally {
    syncingPresets.value = false
  }
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function handleExportJson(rec: StoredCourseRecord) {
  const blob = exportCourseAsJsonBlob(rec.course)
  downloadBlob(blob, `${rec.courseId}.course.json`)
  toast.success(isZh.value ? `已导出 ${rec.courseId}.course.json` : `Exported ${rec.courseId}.course.json`)
}

async function handleExportZip(rec: StoredCourseRecord) {
  try {
    const blob = await exportCourseAsZipBlob(rec)
    downloadBlob(blob, `${rec.courseId}.zip`)
    toast.success(isZh.value ? `已打包导出 ${rec.courseId}.zip` : `Exported ZIP package ${rec.courseId}.zip`)
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'ZIP export failed')
  }
}

async function handleDelete(rec: StoredCourseRecord) {
  if (!window.confirm(t.value.courses.confirmDelete)) return
  await coursesStore.deleteCourse(rec.courseId)
  toast.info(isZh.value ? `已删除课程 "${rec.course.titleZh}"` : `Deleted course "${rec.course.title}"`)
}
</script>

<template>
  <div class="space-y-6">
    <!-- Header -->
    <div class="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold text-slate-900 dark:text-white">{{ t.courses.title }}</h1>
        <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">{{ t.courses.subtitle }}</p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <input
          ref="fileInput"
          type="file"
          accept=".json,.zip"
          multiple
          class="hidden"
          @change="onInputChange"
        />
        <button
          type="button"
          class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-sm transition-colors"
          :disabled="importing"
          @click="triggerFilePicker"
        >
          <Upload class="w-4 h-4" />
          {{ importing ? (isZh ? '正在校验并导入...' : 'Importing...') : t.courses.importJson }}
        </button>

        <button
          type="button"
          class="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium transition-colors"
          :disabled="syncingPresets"
          @click="handleReloadPresets"
        >
          <RefreshCw class="w-4 h-4" :class="{ 'animate-spin': syncingPresets }" />
          {{ t.courses.reloadPresets }}
        </button>
      </div>
    </div>

    <!-- Drag & Drop Zone -->
    <div
      class="rounded-2xl border-2 border-dashed p-5 text-center transition-colors"
      :class="
        isDragging
          ? 'border-indigo-500 bg-indigo-500/10'
          : 'border-slate-300 dark:border-slate-700/80 bg-white/60 dark:bg-slate-900/50'
      "
      @dragover.prevent="isDragging = true"
      @dragleave.prevent="isDragging = false"
      @drop.prevent="onDrop"
    >
      <p class="text-sm text-slate-600 dark:text-slate-300">
        {{
          isZh
            ? '拖拽一个或多个 .json 课程文件或 .zip 课程包（含 course.json、images/、audio/）到此处快速导入或更新'
            : 'Drag & drop one or more .json course files or .zip course bundles (course.json, images/, audio/) here'
        }}
      </p>
    </div>

    <!-- Import Outcomes Log -->
    <div
      v-if="importOutcomes.length"
      class="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5"
    >
      <div class="flex items-center justify-between">
        <h2 class="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {{ isZh ? '最近一次导入校验结果' : 'Latest Import Results' }}
        </h2>
        <button
          type="button"
          class="text-xs text-slate-400 hover:text-slate-600"
          @click="importOutcomes = []"
        >
          {{ isZh ? '清除' : 'Dismiss' }}
        </button>
      </div>

      <div
        v-for="(out, idx) in importOutcomes"
        :key="idx"
        class="p-3 rounded-xl text-xs space-y-1"
        :class="
          out.success
            ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/20'
            : 'bg-rose-500/10 text-rose-800 dark:text-rose-200 border border-rose-500/20'
        "
      >
        <div class="flex items-center gap-2 font-semibold">
          <CheckCircle2 v-if="out.success" class="w-4 h-4 text-emerald-500 shrink-0" />
          <XCircle v-else class="w-4 h-4 text-rose-500 shrink-0" />
          <span>{{ out.fileName }}</span>
          <span v-if="out.success" class="font-normal">
            — {{ out.title }} ({{ out.courseId }}) ·
            {{ out.updated ? (isZh ? '已更新并保留学习记录' : 'Updated preserving progress') : (isZh ? '新课程已导入' : 'New course added') }}
            <template v-if="out.assetCount"> · {{ out.assetCount }} assets</template>
          </span>
        </div>
        <p v-if="out.error" class="pl-6">{{ out.error }}</p>
        <ul v-if="out.issues.length" class="pl-6 list-disc space-y-0.5 opacity-90">
          <li v-for="(iss, iIdx) in out.issues.slice(0, 6)" :key="iIdx">
            [{{ iss.severity }}] {{ iss.path }}: {{ iss.message }}
          </li>
        </ul>
      </div>
    </div>

    <!-- Search, Filter & Sort Toolbar -->
    <div class="flex flex-wrap items-center gap-3">
      <div class="relative flex-1 min-w-[240px]">
        <Search class="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          v-model="searchQuery"
          type="text"
          :placeholder="t.courses.searchPlaceholder"
          class="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <select
        v-model="sortBy"
        class="px-3.5 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
      >
        <option value="date">{{ t.courses.sortByDate }}</option>
        <option value="difficulty">{{ t.courses.sortByDifficulty }}</option>
        <option value="progress">{{ t.courses.sortByProgress }}</option>
      </select>

      <button
        type="button"
        class="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border text-sm font-medium transition-colors"
        :class="
          favoritesOnly
            ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-300'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
        "
        @click="favoritesOnly = !favoritesOnly"
      >
        <Heart class="w-4 h-4" :class="{ 'fill-current': favoritesOnly }" />
        {{ t.courses.favoritesOnly }}
      </button>
    </div>

    <!-- Course Cards Grid -->
    <div
      v-if="filteredCourses.length === 0"
      class="p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center text-sm text-slate-500"
    >
      {{ t.dashboard.noCoursesYet }}
    </div>

    <div v-else class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      <article
        v-for="rec in filteredCourses"
        :key="rec.courseId"
        class="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col shadow-xs hover:shadow-md transition-shadow"
      >
        <div class="relative">
          <MediaImage
            :asset="rec.course.coverImage"
            :course-record="rec"
            :placeholder-title="rec.course.title"
            aspect-class="aspect-[16/9] rounded-none border-0 border-b"
          />
          <button
            type="button"
            class="absolute top-3 right-3 p-2 rounded-full bg-slate-900/65 text-white hover:bg-slate-900/90 transition-colors"
            :aria-label="rec.favorite ? 'Remove favorite' : 'Add favorite'"
            @click="coursesStore.toggleFavorite(rec.courseId)"
          >
            <Heart class="w-4 h-4" :class="{ 'fill-rose-500 text-rose-500': rec.favorite }" />
          </button>
          <span
            class="absolute bottom-3 left-3 px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-slate-900/75 text-white backdrop-blur-sm"
          >
            {{
              rec.source === 'preset'
                ? t.courses.sourcePreset
                : rec.source === 'imported-zip'
                  ? t.courses.sourceZip
                  : t.courses.sourceImported
            }}
          </span>
        </div>

        <div class="p-5 flex-1 flex flex-col justify-between gap-4">
          <div class="space-y-2">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="px-2 py-0.5 rounded bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 font-semibold">
                {{ rec.course.difficulty.label }}
              </span>
              <span class="text-slate-400">{{ formatShortDate(rec.course.updatedAt, settingsStore.settings.locale) }}</span>
            </div>

            <router-link :to="`/courses/${rec.courseId}`" class="block group">
              <h2 class="text-lg font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                {{ isZh ? rec.course.titleZh : rec.course.title }}
              </h2>
              <p class="text-xs text-slate-500 dark:text-slate-400">
                {{ isZh ? rec.course.title : rec.course.titleZh }}
              </p>
            </router-link>

            <p class="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
              {{ rec.course.description }}
            </p>
          </div>

          <div class="space-y-3">
            <!-- Stats pills -->
            <div class="grid grid-cols-3 gap-2 text-center">
              <div class="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <div class="text-sm font-bold text-slate-900 dark:text-white">
                  {{ rec.course.targetWords.length }}
                </div>
                <div class="text-[11px] text-slate-500">{{ t.courses.wordsCount }}</div>
              </div>
              <div class="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <div class="text-sm font-bold text-slate-900 dark:text-white">
                  {{ rec.course.scenes.length }}
                </div>
                <div class="text-[11px] text-slate-500">{{ t.courses.scenesCount }}</div>
              </div>
              <div class="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70">
                <div class="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                  {{ formatPercent(coursesStore.getCoverage(rec.courseId)?.overallCoverageRate) }}
                </div>
                <div class="text-[11px] text-slate-500">{{ t.courses.coverageRate }}</div>
              </div>
            </div>

            <!-- Progress bar -->
            <div class="space-y-1">
              <div class="flex justify-between text-xs">
                <span class="text-slate-500">{{ t.courses.progress }}</span>
                <span class="font-semibold text-indigo-600 dark:text-indigo-400">
                  {{ formatPercent(learningStore.getCourseProgressPercent(rec.courseId, rec.course.scenes.length)) }}
                </span>
              </div>
              <div class="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  class="h-full rounded-full bg-indigo-500"
                  :style="{
                    width: `${Math.round(learningStore.getCourseProgressPercent(rec.courseId, rec.course.scenes.length) * 100)}%`
                  }"
                />
              </div>
            </div>

            <!-- Action buttons -->
            <div class="flex items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <router-link
                :to="`/courses/${rec.courseId}`"
                class="flex-1 text-center py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
              >
                {{ t.courses.openCourse }}
              </router-link>

              <button
                type="button"
                class="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                :title="t.courses.exportJson"
                @click="handleExportJson(rec)"
              >
                <FileJson class="w-4 h-4" />
              </button>

              <button
                type="button"
                class="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                :title="t.courses.exportZip"
                @click="handleExportZip(rec)"
              >
                <Archive class="w-4 h-4" />
              </button>

              <button
                type="button"
                class="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-500/10"
                :title="t.courses.deleteCourse"
                @click="handleDelete(rec)"
              >
                <Trash2 class="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </article>
    </div>
  </div>
</template>
