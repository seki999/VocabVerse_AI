<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  CloudDownload,
  Download,
  RefreshCw,
  Upload,
  Volume2,
  CheckCircle2,
  AlertTriangle
} from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { useCoursesStore } from '@/stores/courses'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useLearningStore } from '@/stores/learning'
import { useToastStore } from '@/stores/toast'
import { audioEngine, type SpeechDiagnostics } from '@/services/audioEngine'
import {
  cacheCourseForOffline,
  exportLearningBackup,
  restoreLearningBackup
} from '@/services/backupService'
import type { AccentCode, ThemeMode, UiLocale } from '@/types'

const settingsStore = useSettingsStore()
const coursesStore = useCoursesStore()
const vocabStore = useVocabularyStore()
const learningStore = useLearningStore()
const toast = useToastStore()

const t = computed(() => settingsStore.t)
const isZh = computed(() => settingsStore.settings.locale === 'zh')

const srsText = ref(settingsStore.settings.srsIntervalsDays.join(', '))
const diagnostics = ref<SpeechDiagnostics>(audioEngine.getDiagnostics())
const restoreInput = ref<HTMLInputElement | null>(null)
const cachingAll = ref(false)

const englishVoices = computed(() =>
  diagnostics.value.voices.filter((v) => v.lang.toLowerCase().startsWith('en'))
)
const chineseVoices = computed(() =>
  diagnostics.value.voices.filter((v) => v.lang.toLowerCase().startsWith('zh'))
)

function refreshSpeechDiagnostics() {
  diagnostics.value = audioEngine.getDiagnostics()
}

async function saveSrsIntervals() {
  const parsed = srsText.value
    .split(/[,\s，]+/)
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= 365)
    .map((n) => Math.round(n))

  if (parsed.length === 0) {
    toast.warning(isZh.value ? '请输入有效的正整数天数（如 1, 2, 4, 7, 14, 30）' : 'Please enter valid positive day numbers')
    return
  }

  await settingsStore.updateSettings({ srsIntervalsDays: parsed })
  srsText.value = parsed.join(', ')
  toast.success(isZh.value ? '间隔复习周期已更新' : 'SRS intervals updated')
}

async function testSpeech() {
  const res = await audioEngine.speakQuick(
    'Welcome to VocabVerse AI. Consistent exposure across rich contexts builds lasting mastery.',
    settingsStore.settings.preferredAccent,
    settingsStore.settings.defaultPlaybackRate,
    settingsStore.settings.defaultVolume,
    settingsStore.settings.preferredEnglishVoiceUri
  )
  if (!res.started && res.warning) {
    toast.warning(res.warning)
  } else if (res.warning) {
    toast.info(res.warning)
  }
}

async function handleExportBackup() {
  const payload = await exportLearningBackup()
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `vocabverse-learning-backup-${new Date().toISOString().slice(0, 10)}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast.success(isZh.value ? '学习记录 JSON 备份已导出' : 'Learning backup exported')
}

async function handleRestoreChange(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const raw = JSON.parse(text)
    const res = await restoreLearningBackup(raw)
    await Promise.all([
      vocabStore.reloadFromDb(),
      learningStore.reloadFromDb(),
      settingsStore.init()
    ])
    toast.success(
      isZh.value
        ? `恢复成功：${res.vocabularyCount} 词、${res.progressCount} 条场景进度、${res.quizCount} 次测验记录`
        : `Restored ${res.vocabularyCount} words, ${res.progressCount} scene progress records, ${res.quizCount} quiz attempts`
    )
  } catch (err) {
    toast.error(err instanceof Error ? err.message : 'Restore failed')
  } finally {
    if (restoreInput.value) restoreInput.value.value = ''
  }
}

async function cacheAllCoursesOffline() {
  cachingAll.value = true
  let totalUrls = 0
  try {
    for (const rec of coursesStore.coursesList) {
      const res = await cacheCourseForOffline(rec)
      totalUrls += res.cachedUrls
    }
    toast.success(
      isZh.value
        ? `已缓存全部课程共 ${totalUrls} 个离线资源文件`
        : `Cached ${totalUrls} offline assets across all courses`
    )
  } finally {
    cachingAll.value = false
  }
}

onMounted(() => {
  refreshSpeechDiagnostics()
  setTimeout(refreshSpeechDiagnostics, 600)
})
</script>

<template>
  <div class="max-w-4xl mx-auto space-y-6">
    <div>
      <h1 class="text-2xl font-bold text-slate-900 dark:text-white">{{ t.settings.title }}</h1>
    </div>

    <!-- Appearance & Language -->
    <section class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
      <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ t.settings.appearance }}</h2>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <label class="space-y-1.5">
          <span class="text-xs font-semibold text-slate-500">{{ isZh ? '主题模式' : 'Theme' }}</span>
          <select
            :value="settingsStore.settings.theme"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            @change="settingsStore.updateSettings({ theme: ($event.target as HTMLSelectElement).value as ThemeMode })"
          >
            <option value="dark">{{ isZh ? '深色模式 (Dark)' : 'Dark' }}</option>
            <option value="light">{{ isZh ? '浅色模式 (Light)' : 'Light' }}</option>
            <option value="system">{{ isZh ? '跟随系统 (System)' : 'System' }}</option>
          </select>
        </label>

        <label class="space-y-1.5">
          <span class="text-xs font-semibold text-slate-500">{{ t.settings.language }}</span>
          <select
            :value="settingsStore.settings.locale"
            class="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm"
            @change="settingsStore.updateSettings({ locale: ($event.target as HTMLSelectElement).value as UiLocale })"
          >
            <option value="zh">简体中文</option>
            <option value="en">English</option>
          </select>
        </label>
      </div>

      <div class="space-y-2">
        <div class="flex justify-between text-xs">
          <span class="font-semibold text-slate-500">{{ t.settings.fontSize }}</span>
          <span class="font-mono text-indigo-600 dark:text-indigo-400">
            {{ Math.round(settingsStore.settings.fontSizeScale * 100) }}%
          </span>
        </div>
        <input
          type="range"
          min="0.85"
          max="1.25"
          step="0.05"
          :value="settingsStore.settings.fontSizeScale"
          class="w-full accent-indigo-600"
          @input="settingsStore.updateSettings({ fontSizeScale: Number(($event.target as HTMLInputElement).value) })"
        />
      </div>
    </section>

    <!-- Audio & Web Speech Diagnostics -->
    <section class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
      <div class="flex items-center justify-between gap-2">
        <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ t.settings.audioVoice }}</h2>
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            @click="testSpeech"
          >
            <Volume2 class="w-3.5 h-3.5" />
            {{ isZh ? '测试朗读' : 'Test Voice' }}
          </button>
          <button
            type="button"
            class="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            @click="refreshSpeechDiagnostics"
          >
            <RefreshCw class="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        class="p-3.5 rounded-xl text-xs flex items-start gap-2.5"
        :class="
          diagnostics.speechApiSupported
            ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/20'
            : 'bg-rose-500/10 text-rose-800 dark:text-rose-200 border border-rose-500/20'
        "
      >
        <CheckCircle2 v-if="diagnostics.speechApiSupported" class="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
        <AlertTriangle v-else class="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
        <div class="space-y-1">
          <p class="font-semibold">
            {{
              diagnostics.speechApiSupported
                ? isZh
                  ? `Web Speech API 可用（已检测到 ${diagnostics.voicesLoaded} 个系统语音）`
                  : `Web Speech API available (${diagnostics.voicesLoaded} voices detected)`
                : isZh
                  ? '当前浏览器不支持 Web Speech API，请导入含真实音频文件的课程包。'
                  : 'Web Speech API is not supported in this browser.'
            }}
          </p>
          <p class="opacity-85">
            en-US: {{ diagnostics.availableAccents['en-US'] ? '✓' : '✗' }} ·
            en-GB: {{ diagnostics.availableAccents['en-GB'] ? '✓' : '✗' }} ·
            en-AU: {{ diagnostics.availableAccents['en-AU'] ? '✓' : '✗' }} ·
            zh-CN: {{ diagnostics.hasChineseVoice ? '✓' : '✗' }}
          </p>
          <p class="opacity-75">
            {{
              isZh
                ? '注：浏览器离线语音能力取决于操作系统已安装的本地语音引擎，无法保证所有云端 TTS 语音均可离线播放。'
                : 'Note: Offline TTS depends on locally installed OS voices; cloud voices require connectivity.'
            }}
          </p>
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label class="space-y-1">
          <span class="text-xs font-medium text-slate-500">{{ isZh ? '首选英语口音' : 'Preferred Accent' }}</span>
          <select
            :value="settingsStore.settings.preferredAccent"
            class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            @change="settingsStore.updateSettings({ preferredAccent: ($event.target as HTMLSelectElement).value as AccentCode })"
          >
            <option value="en-US">American English (en-US)</option>
            <option value="en-GB">British English (en-GB)</option>
            <option value="en-AU">Australian English (en-AU)</option>
          </select>
        </label>

        <label class="space-y-1">
          <span class="text-xs font-medium text-slate-500">{{ isZh ? '默认英语语音（可选）' : 'Default English Voice' }}</span>
          <select
            :value="settingsStore.settings.preferredEnglishVoiceUri"
            class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            @change="settingsStore.updateSettings({ preferredEnglishVoiceUri: ($event.target as HTMLSelectElement).value })"
          >
            <option value="">{{ isZh ? '自动按角色口音与性别匹配' : 'Auto-match per speaker' }}</option>
            <option v-for="v in englishVoices" :key="v.voiceURI" :value="v.voiceURI">
              {{ v.name }} ({{ v.lang }})
            </option>
          </select>
        </label>

        <label class="space-y-1">
          <span class="text-xs font-medium text-slate-500">{{ isZh ? '默认中文语音（可选）' : 'Default Chinese Voice' }}</span>
          <select
            :value="settingsStore.settings.preferredChineseVoiceUri"
            class="w-full px-3 py-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            @change="settingsStore.updateSettings({ preferredChineseVoiceUri: ($event.target as HTMLSelectElement).value })"
          >
            <option value="">{{ isZh ? '自动匹配中文语音' : 'Auto-match Chinese voice' }}</option>
            <option v-for="v in chineseVoices" :key="v.voiceURI" :value="v.voiceURI">
              {{ v.name }} ({{ v.lang }})
            </option>
          </select>
        </label>
      </div>
    </section>

    <!-- SRS Intervals -->
    <section class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
      <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ t.settings.srsConfig }}</h2>
      <p class="text-xs text-slate-500">
        {{ isZh ? '用逗号分隔各阶段间隔天数，例如：1, 2, 4, 7, 14, 30' : 'Comma-separated review intervals in days, e.g.: 1, 2, 4, 7, 14, 30' }}
      </p>
      <div class="flex gap-2 max-w-md">
        <input
          v-model="srsText"
          type="text"
          class="flex-1 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-mono"
        />
        <button
          type="button"
          class="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold"
          @click="saveSrsIntervals"
        >
          {{ isZh ? '保存' : 'Save' }}
        </button>
      </div>
    </section>

    <!-- Backup & Restore + Offline Cache -->
    <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
      <section class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ t.settings.backupRestore }}</h2>
        <p class="text-xs text-slate-500 leading-relaxed">
          {{
            isZh
              ? '将全局词库掌握度、复习计划、场景进度、TOEIC/测验记录与收藏例句导出为 JSON 文件，随时在任意设备恢复。'
              : 'Export your global vocabulary bank, SRS schedule, scene progress, quiz history, and saved sentences to JSON and restore anytime.'
          }}
        </p>
        <div class="flex flex-wrap gap-2.5">
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            @click="handleExportBackup"
          >
            <Download class="w-4 h-4" />
            {{ t.settings.exportBackup }}
          </button>

          <input
            ref="restoreInput"
            type="file"
            accept=".json"
            class="hidden"
            @change="handleRestoreChange"
          />
          <button
            type="button"
            class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold"
            @click="restoreInput?.click()"
          >
            <Upload class="w-4 h-4" />
            {{ t.settings.importBackup }}
          </button>
        </div>
      </section>

      <section class="p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <h2 class="text-base font-bold text-slate-900 dark:text-white">{{ t.settings.offlineCache }}</h2>
        <p class="text-xs text-slate-500 leading-relaxed">
          {{
            isZh
              ? '本网站支持 PWA 安装，所有学习记录默认存储在本地 IndexedDB。点击下方按钮可将已加载的课程 JSON 与图片/音频提前写入浏览器离线缓存。'
              : 'Installable as a PWA with IndexedDB local persistence. Click below to pre-cache all course JSON and media assets for offline study.'
          }}
        </p>
        <button
          type="button"
          class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
          :disabled="cachingAll"
          @click="cacheAllCoursesOffline"
        >
          <CloudDownload class="w-4 h-4" />
          {{
            cachingAll
              ? isZh
                ? '正在缓存离线资源...'
                : 'Caching resources...'
              : isZh
                ? '一键缓存全部课程供离线学习'
                : 'Cache All Courses Offline'
          }}
        </button>
      </section>
    </div>
  </div>
</template>
