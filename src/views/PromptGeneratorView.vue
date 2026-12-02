<script setup lang="ts">
import { computed, ref } from 'vue'
import { Check, Copy, Download, PlusCircle, ShieldCheck } from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useToastStore } from '@/stores/toast'
import { generateCoursePrompt } from '@/utils/promptGenerator'

const settingsStore = useSettingsStore()
const vocabStore = useVocabularyStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const courseId = ref('course-toeic-batch-01')
const courseTopicHint = ref('Global business innovation, urban technology, journalism, and daily workplace dilemmas')
const rawWordsInput = ref(
  'negotiate\ncollaborate\nstreamline\nallocate\nbenchmark\nresilient\nscrutinize\nincentive\nmitigate\nconsensus'
)
const sceneCount = ref(7)
const difficultyLabel = ref('TOEIC 800-900')
const cefr = ref('C1')
const toeicRange = ref('800-900')
const difficultyLevel = ref(4)
const durationRangeMinutes = ref('5-10')
const imageStrategy = ref<'per-paragraph' | 'key-moments' | 'cover-only'>('per-paragraph')
const generateTtsAudio = ref(false)
const includeBilingualSubtitles = ref(true)
const includeQuizzes = ref(true)
const weaveUnmasteredWords = ref(true)
const copied = ref(false)

const parsedWords = computed(() =>
  rawWordsInput.value
    .split(/[\n,，;；]+/)
    .map((w) => w.trim())
    .filter(Boolean)
)

const unmasteredList = computed(() =>
  vocabStore.unmasteredWords.slice(0, 15).map((w) => w.lemma)
)

const generatedPrompt = computed(() =>
  generateCoursePrompt({
    courseId: courseId.value.trim() || 'course-custom-01',
    courseTopicHint: courseTopicHint.value.trim(),
    targetWords: parsedWords.value,
    unmasteredWords: unmasteredList.value,
    sceneCount: sceneCount.value,
    difficultyLabel: difficultyLabel.value,
    difficultyLevel: difficultyLevel.value,
    cefr: cefr.value,
    toeicRange: toeicRange.value,
    durationRangeMinutes: durationRangeMinutes.value,
    imageStrategy: imageStrategy.value,
    generateTtsAudio: generateTtsAudio.value,
    includeBilingualSubtitles: includeBilingualSubtitles.value,
    includeQuizzes: includeQuizzes.value,
    weaveUnmasteredWords: weaveUnmasteredWords.value
  })
)

function appendUnmasteredWords() {
  const existing = new Set(parsedWords.value.map((w) => w.toLowerCase()))
  const toAdd = vocabStore.unmasteredWords
    .map((w) => w.lemma)
    .filter((l) => !existing.has(l.toLowerCase()))
    .slice(0, 20)
  if (!toAdd.length) {
    toast.info(isZh.value ? '没有新的未掌握单词可添加' : 'No additional unmastered words to add')
    return
  }
  rawWordsInput.value = [...parsedWords.value, ...toAdd].join('\n')
  toast.success(isZh.value ? `已追加 ${toAdd.length} 个未掌握单词` : `Added ${toAdd.length} unmastered word(s)`)
}

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(generatedPrompt.value)
    copied.value = true
    toast.success(t.value.prompt.copied)
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    toast.warning(isZh.value ? '复制失败，请手动选中右侧文本复制' : 'Clipboard access denied; please select & copy manually')
  }
}

function downloadPrompt() {
  const blob = new Blob([generatedPrompt.value], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${courseId.value || 'vocabverse-course'}-prompt.md`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
</script>

<template>
  <div class="space-y-6">
    <div>
      <h1 class="text-2xl font-bold text-slate-900 dark:text-white">{{ t.prompt.title }}</h1>
      <p class="text-sm text-slate-500 dark:text-slate-400 mt-1">{{ t.prompt.subtitle }}</p>
    </div>

    <div
      class="flex items-center gap-2.5 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-800 dark:text-emerald-200"
    >
      <ShieldCheck class="w-4 h-4 shrink-0 text-emerald-500" />
      <span>
        {{
          isZh
            ? '纯前端安全提示：本页面无需填写或保存任何外部 AI API Key，生成提示词后直接发送给 Codex、ChatGPT 或 Gemini 即可。'
            : 'Privacy note: No external AI API keys are required or stored here. Copy the generated prompt directly into Codex, ChatGPT, or Gemini.'
        }}
      </span>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <!-- Left: Configuration Form -->
      <div class="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <label class="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {{ isZh ? `目标单词列表（每行或逗号分隔，当前 ${parsedWords.length} 词）` : `Target Words (${parsedWords.length} words)` }}
            </label>
            <button
              type="button"
              class="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
              @click="appendUnmasteredWords"
            >
              <PlusCircle class="w-3.5 h-3.5" />
              {{ t.prompt.importUnmastered }}
            </button>
          </div>
          <textarea
            v-model="rawWordsInput"
            rows="7"
            class="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div class="grid grid-cols-2 gap-3">
          <label class="space-y-1">
            <span class="text-xs font-medium text-slate-600 dark:text-slate-300">courseId</span>
            <input
              v-model="courseId"
              type="text"
              class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-mono"
            />
          </label>

          <label class="space-y-1">
            <span class="text-xs font-medium text-slate-600 dark:text-slate-300">
              {{ isZh ? '场景数量（默认 7）' : 'Scene Count (default 7)' }}
            </span>
            <input
              v-model.number="sceneCount"
              type="number"
              min="2"
              max="20"
              class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </label>

          <label class="space-y-1">
            <span class="text-xs font-medium text-slate-600 dark:text-slate-300">
              {{ isZh ? '英语难度标签' : 'Difficulty Label' }}
            </span>
            <input
              v-model="difficultyLabel"
              type="text"
              class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </label>

          <label class="space-y-1">
            <span class="text-xs font-medium text-slate-600 dark:text-slate-300">
              {{ isZh ? '每场景时长（分钟）' : 'Minutes / Scene' }}
            </span>
            <input
              v-model="durationRangeMinutes"
              type="text"
              class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
          </label>
        </div>

        <label class="block space-y-1">
          <span class="text-xs font-medium text-slate-600 dark:text-slate-300">
            {{ isZh ? '图片数量策略' : 'Image Strategy' }}
          </span>
          <select
            v-model="imageStrategy"
            class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
          >
            <option value="per-paragraph">{{ isZh ? '每段配图 + 场景封面（最丰富视觉记忆）' : 'Per-paragraph + scene covers' }}</option>
            <option value="key-moments">{{ isZh ? '每场景 3-5 张关键情节图 + 封面' : '3-5 key moments per scene + covers' }}</option>
            <option value="cover-only">{{ isZh ? '仅场景封面 + TOEIC 图片题配图' : 'Scene covers + TOEIC photograph items' }}</option>
          </select>
        </label>

        <div class="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="generateTtsAudio" type="checkbox" class="accent-indigo-600 rounded" />
            <span>{{ isZh ? '要求生成真实 TTS 音频文件（MP3/OGG）' : 'Request bundled TTS audio files' }}</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="includeBilingualSubtitles" type="checkbox" class="accent-indigo-600 rounded" />
            <span>{{ isZh ? '包含完整中英双语字幕' : 'Include full bilingual subtitles' }}</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="includeQuizzes" type="checkbox" class="accent-indigo-600 rounded" />
            <span>{{ isZh ? '包含 TOEIC 模拟考试与多题型场景测验' : 'Include TOEIC mock exam & scene quizzes' }}</span>
          </label>
          <label class="flex items-center gap-2 cursor-pointer">
            <input v-model="weaveUnmasteredWords" type="checkbox" class="accent-indigo-600 rounded" />
            <span>
              {{ isZh ? `自动融入全局词库未掌握词（当前可融入 ${unmasteredList.length} 词）` : `Weave previously unmastered words (${unmasteredList.length})` }}
            </span>
          </label>
        </div>
      </div>

      <!-- Right: Live Generated Prompt Preview -->
      <div class="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col">
        <div class="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span class="text-xs font-semibold uppercase tracking-wider text-slate-500">
            {{ isZh ? '实时生成的 Schema 规范提示词' : 'Generated Schema-Compliant Prompt' }}
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
              @click="copyPrompt"
            >
              <Check v-if="copied" class="w-3.5 h-3.5" />
              <Copy v-else class="w-3.5 h-3.5" />
              {{ t.prompt.copyPrompt }}
            </button>
            <button
              type="button"
              class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium"
              @click="downloadPrompt"
            >
              <Download class="w-3.5 h-3.5" />
              {{ t.prompt.downloadPrompt }}
            </button>
          </div>
        </div>

        <pre
          class="p-5 text-xs leading-relaxed font-mono text-slate-700 dark:text-slate-200 overflow-auto max-h-[68vh] whitespace-pre-wrap bg-slate-50/70 dark:bg-slate-950/60"
        >{{ generatedPrompt }}</pre>
      </div>
    </div>
  </div>
</template>
