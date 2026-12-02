<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { AlertTriangle, BookOpen, CheckCircle2, ExternalLink, Play, Search, X } from 'lucide-vue-next'
import type { Course, CourseCoverageReport, WordSceneCoverageCell } from '@/types'
import { formatPercent } from '@/utils/format'
import { useSettingsStore } from '@/stores/settings'

const props = defineProps<{
  course: Course
  report: CourseCoverageReport
}>()

const router = useRouter()
const settingsStore = useSettingsStore()

const searchQuery = ref('')
const filterMode = ref<'all' | 'incomplete'>('all')
const selectedCell = ref<WordSceneCoverageCell | null>(null)

const isZh = computed(() => settingsStore.settings.locale === 'zh')

const filteredWords = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return props.course.targetWords.filter((w) => {
    const matchText = !q || w.lemma.toLowerCase().includes(q) || w.meanings.some((m) => m.zh.includes(q))
    if (!matchText) return false
    if (filterMode.value === 'incomplete') {
      return props.report.byWord[w.id]?.coveredSceneCount < props.course.scenes.length
    }
    return true
  })
})

const selectedScene = computed(() =>
  selectedCell.value ? props.course.scenes.find((s) => s.id === selectedCell.value!.sceneId) : null
)

const selectedWordObj = computed(() =>
  selectedCell.value ? props.course.targetWords.find((w) => w.id === selectedCell.value!.wordId) : null
)

function jumpToOccurrence(sceneId: string, segmentId?: string, mode: 'play' | 'read' | 'quiz' = 'play') {
  const query = segmentId ? { segment: segmentId } : undefined
  if (mode === 'play') {
    void router.push({ name: 'scene-player', params: { courseId: props.course.courseId, sceneId }, query })
  } else if (mode === 'read') {
    void router.push({ name: 'scene-reader', params: { courseId: props.course.courseId, sceneId }, query })
  } else {
    void router.push({ name: 'scene-quiz', params: { courseId: props.course.courseId, sceneId } })
  }
}
</script>

<template>
  <div class="space-y-5">
    <!-- Summary Banner -->
    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="text-xs text-slate-500 dark:text-slate-400">
          {{ isZh ? '实测全课程覆盖率' : 'Verified Overall Coverage' }}
        </div>
        <div class="mt-1 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
          {{ formatPercent(report.overallCoverageRate) }}
        </div>
        <div class="text-xs text-slate-500 mt-0.5">
          {{ report.coveredSlots }} / {{ report.idealSlots }}
          {{ isZh ? '词×场景槽位（基于实际文本校验）' : 'word-scene slots (text-verified)' }}
        </div>
      </div>

      <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="text-xs text-slate-500 dark:text-slate-400">
          {{ isZh ? '目标词汇 × 场景规模' : 'Matrix Dimensions' }}
        </div>
        <div class="mt-1 text-2xl font-bold text-slate-900 dark:text-white">
          {{ report.totalWords }} × {{ report.totalScenes }}
        </div>
        <div class="text-xs text-slate-500 mt-0.5">
          {{ isZh ? '支持词形变化与显式词形映射' : 'Supports inflections & explicit forms' }}
        </div>
      </div>

      <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="text-xs text-slate-500 dark:text-slate-400">
          {{ isZh ? '完全未覆盖目标词' : 'Uncovered Words (0 scenes)' }}
        </div>
        <div
          class="mt-1 text-2xl font-bold"
          :class="report.uncoveredWordIds.length === 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'"
        >
          {{ report.uncoveredWordIds.length }}
        </div>
        <div class="text-xs text-slate-500 mt-0.5">
          {{
            report.uncoveredWordIds.length === 0
              ? isZh
                ? '全部目标词均在实际内容中出现'
                : 'All words appear in real content'
              : isZh
                ? '需要补充到场景正文中'
                : 'Missing from real scene text'
          }}
        </div>
      </div>

      <div class="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div class="text-xs text-slate-500 dark:text-slate-400">
          {{ isZh ? '校验说明' : 'Verification Policy' }}
        </div>
        <div class="mt-1 flex items-center gap-1.5 text-sm font-medium text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 class="w-4 h-4 shrink-0" />
          <span>{{ isZh ? '独立正文扫描完成' : 'Independent Scan Active' }}</span>
        </div>
        <div class="text-xs text-slate-500 mt-1">
          {{ isZh ? '仅答案解析中出现的词不计入有效覆盖' : 'Explanations alone do not count as coverage' }}
        </div>
      </div>
    </div>

    <!-- Mismatch Warning if JSON declared rate disagrees with verified rate -->
    <div
      v-if="report.coverageMismatchWarning"
      class="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 text-amber-900 dark:text-amber-200 text-sm"
    >
      <AlertTriangle class="w-5 h-5 shrink-0 mt-0.5 text-amber-500" />
      <div>
        <p class="font-semibold">
          {{ isZh ? '覆盖率声明差异提醒' : 'Declared vs Verified Coverage Mismatch' }}
        </p>
        <p class="text-xs opacity-90 mt-0.5">
          {{
            isZh
              ? `课程 JSON 声明覆盖率为 ${formatPercent(report.declaredCoverageRate)}，但实际正文校验结果为 ${formatPercent(report.overallCoverageRate)}。系统以实际文本校验结果为准。`
              : `Course JSON declared ${formatPercent(report.declaredCoverageRate)}, but independent text verification measured ${formatPercent(report.overallCoverageRate)}.`
          }}
        </p>
      </div>
    </div>

    <!-- Filter Controls -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="relative flex-1 min-w-[220px] max-w-sm">
        <Search class="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          v-model="searchQuery"
          type="text"
          :placeholder="isZh ? '筛选目标单词或中文释义...' : 'Filter target words...'"
          class="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-indigo-500"
        />
      </div>

      <div class="flex items-center gap-2 text-xs">
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg border font-medium"
          :class="
            filterMode === 'all'
              ? 'bg-indigo-600 border-indigo-600 text-white'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          "
          @click="filterMode = 'all'"
        >
          {{ isZh ? `全部单词 (${course.targetWords.length})` : `All Words (${course.targetWords.length})` }}
        </button>
        <button
          type="button"
          class="px-3 py-1.5 rounded-lg border font-medium"
          :class="
            filterMode === 'incomplete'
              ? 'bg-amber-600 border-amber-600 text-white'
              : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
          "
          @click="filterMode = 'incomplete'"
        >
          {{ isZh ? '仅看未满覆盖' : 'Incomplete Only' }}
        </button>
      </div>
    </div>

    <!-- Interactive N x M Matrix Table -->
    <div class="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
      <table class="w-full border-collapse text-left text-xs">
        <thead>
          <tr class="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/80">
            <th class="sticky left-0 z-10 bg-slate-50 dark:bg-slate-900 px-4 py-3 font-semibold text-slate-700 dark:text-slate-200 min-w-[170px] border-r border-slate-200 dark:border-slate-800">
              {{ isZh ? '目标单词' : 'Target Word' }}
            </th>
            <th
              v-for="(scene, sIdx) in course.scenes"
              :key="scene.id"
              class="px-2.5 py-3 text-center font-semibold text-slate-700 dark:text-slate-200 min-w-[96px]"
            >
              <div class="truncate max-w-[110px] mx-auto" :title="scene.title">
                S{{ sIdx + 1 }} · {{ isZh ? scene.titleZh : scene.title }}
              </div>
              <div class="text-[11px] font-normal text-indigo-600 dark:text-indigo-400 mt-0.5">
                {{ formatPercent(report.byScene[scene.id]?.coverageRate) }}
              </div>
            </th>
            <th class="px-3 py-3 text-center font-semibold text-slate-700 dark:text-slate-200 min-w-[72px]">
              {{ isZh ? '覆盖' : 'Total' }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
          <tr
            v-for="word in filteredWords"
            :key="word.id"
            class="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
          >
            <td class="sticky left-0 z-10 bg-white dark:bg-slate-900 px-4 py-2.5 border-r border-slate-200 dark:border-slate-800">
              <div class="font-semibold text-slate-900 dark:text-white">{{ word.lemma }}</div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[155px]">
                {{ word.meanings[0]?.zh }}
              </div>
            </td>

            <td
              v-for="scene in course.scenes"
              :key="scene.id"
              class="p-1.5 text-center"
            >
              <button
                type="button"
                class="w-full py-2 px-1.5 rounded-lg font-semibold transition-all focus:outline-none focus:ring-2 focus:ring-indigo-500"
                :class="{
                  'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 hover:bg-emerald-500/25':
                    report.matrix[word.id]?.[scene.id]?.covered,
                  'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25':
                    !report.matrix[word.id]?.[scene.id]?.covered &&
                    (report.matrix[word.id]?.[scene.id]?.explanationOnlyCount || 0) > 0,
                  'bg-slate-100 dark:bg-slate-800/70 text-slate-400 dark:text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800':
                    !report.matrix[word.id]?.[scene.id]?.covered &&
                    (report.matrix[word.id]?.[scene.id]?.explanationOnlyCount || 0) === 0,
                  'ring-2 ring-indigo-500':
                    selectedCell?.wordId === word.id && selectedCell?.sceneId === scene.id
                }"
                :title="`${word.lemma} in ${scene.title}`"
                @click="selectedCell = report.matrix[word.id][scene.id]"
              >
                <span v-if="report.matrix[word.id]?.[scene.id]?.covered">
                  ✓ {{ report.matrix[word.id][scene.id].contentCount }}
                </span>
                <span v-else-if="(report.matrix[word.id]?.[scene.id]?.explanationOnlyCount || 0) > 0">
                  {{ isZh ? '仅解析' : 'Expl.' }}
                </span>
                <span v-else>—</span>
              </button>
            </td>

            <td class="px-3 py-2 text-center font-semibold text-slate-700 dark:text-slate-300">
              {{ report.byWord[word.id]?.coveredSceneCount }}/{{ course.scenes.length }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Selected Cell Example Inspector Panel -->
    <div
      v-if="selectedCell && selectedScene && selectedWordObj"
      class="p-5 rounded-xl bg-white dark:bg-slate-900 border border-indigo-500/40 shadow-lg space-y-4"
    >
      <div class="flex items-start justify-between gap-3">
        <div>
          <div class="flex items-center gap-2 flex-wrap">
            <span class="text-lg font-bold text-slate-900 dark:text-white">
              {{ selectedWordObj.lemma }}
            </span>
            <span class="text-slate-400">×</span>
            <span class="text-sm font-semibold text-indigo-600 dark:text-indigo-400">
              {{ isZh ? selectedScene.titleZh : selectedScene.title }}
            </span>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {{
              isZh
                ? `正文中出现 ${selectedCell.contentCount} 次 · 仅解析中出现 ${selectedCell.explanationOnlyCount} 次`
                : `${selectedCell.contentCount} real content occurrence(s) · ${selectedCell.explanationOnlyCount} explanation-only`
            }}
          </p>
        </div>

        <button
          type="button"
          class="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
          @click="selectedCell = null"
        >
          <X class="w-4 h-4" />
        </button>
      </div>

      <div v-if="selectedCell.occurrences.length === 0" class="text-sm text-slate-500 dark:text-slate-400 py-2">
        {{ isZh ? '该单词在此场景正文中暂未出现。' : 'This word does not appear in this scene yet.' }}
      </div>

      <div v-else class="space-y-2.5">
        <div
          v-for="(occ, idx) in selectedCell.occurrences"
          :key="idx"
          class="p-3.5 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/60 space-y-2"
        >
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-2 text-xs">
              <span
                class="px-2 py-0.5 rounded font-medium"
                :class="
                  occ.sourceType === 'explanation-only'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                "
              >
                {{ occ.sourceType }}
              </span>
              <span class="text-slate-500">
                {{ isZh ? '匹配词形' : 'Matched form' }}:
                <strong class="text-slate-800 dark:text-slate-200">{{ occ.matchedForm }}</strong>
              </span>
            </div>

            <div class="flex items-center gap-1.5">
              <button
                v-if="occ.sourceType === 'segment'"
                type="button"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                @click="jumpToOccurrence(occ.sceneId, occ.segmentId, 'play')"
              >
                <Play class="w-3 h-3" />
                {{ isZh ? '跳到播放器' : 'Play Here' }}
              </button>
              <button
                v-if="occ.sourceType === 'segment'"
                type="button"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium"
                @click="jumpToOccurrence(occ.sceneId, occ.segmentId, 'read')"
              >
                <BookOpen class="w-3 h-3" />
                {{ isZh ? '跳到阅读' : 'Read Here' }}
              </button>
              <button
                v-if="occ.sourceType === 'quiz-content' || occ.sourceType === 'passage'"
                type="button"
                class="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium"
                @click="jumpToOccurrence(occ.sceneId, occ.segmentId, 'quiz')"
              >
                <ExternalLink class="w-3 h-3" />
                {{ isZh ? '前往题目' : 'Open Quiz' }}
              </button>
            </div>
          </div>

          <p class="text-sm text-slate-900 dark:text-slate-100 leading-relaxed whitespace-pre-line">
            {{ occ.textEn }}
          </p>
          <p v-if="occ.textZh" class="text-xs text-slate-500 dark:text-slate-400">
            {{ occ.textZh }}
          </p>
        </div>
      </div>
    </div>
  </div>
</template>
