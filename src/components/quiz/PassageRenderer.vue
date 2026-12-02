<script setup lang="ts">
import { computed } from 'vue'
import { Mail, MessageSquare, FileText, Table as TableIcon, Megaphone, Headphones } from 'lucide-vue-next'
import type { Passage, StoredCourseRecord, TargetWord } from '@/types'
import MediaImage from '@/components/common/MediaImage.vue'
import WordHighlighter from '@/components/common/WordHighlighter.vue'

const props = withDefaults(
  defineProps<{
    passage: Passage
    targetWords: TargetWord[]
    courseRecord?: StoredCourseRecord | null
    showTranslation?: boolean
    highlightWords?: boolean
    hideTranscriptText?: boolean
  }>(),
  {
    courseRecord: null,
    showTranslation: false,
    highlightWords: true,
    hideTranscriptText: false
  }
)

const emit = defineEmits<{
  selectWord: [payload: { wordId: string; surfaceForm: string }]
  zoomImage: [payload: { src: string; alt: string; caption?: string }]
}>()

const formatBadge = computed(() => {
  const map: Record<Passage['format'], string> = {
    article: 'Article',
    email: 'E-mail',
    advertisement: 'Advertisement',
    table: 'Table / Schedule',
    notice: 'Notice',
    chat: 'Text Message Chain',
    memo: 'Memo',
    form: 'Form',
    'listening-script': 'Listening Transcript',
    other: 'Document'
  }
  return map[props.passage.format] || 'Document'
})
</script>

<template>
  <div
    class="rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/90 overflow-hidden shadow-xs"
  >
    <!-- Header Bar -->
    <div
      class="px-4 py-2.5 bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 flex items-center justify-between gap-2"
    >
      <div class="flex items-center gap-2">
        <Mail v-if="passage.format === 'email'" class="w-4 h-4 text-indigo-500" />
        <MessageSquare v-else-if="passage.format === 'chat'" class="w-4 h-4 text-emerald-500" />
        <TableIcon v-else-if="passage.format === 'table'" class="w-4 h-4 text-sky-500" />
        <Megaphone v-else-if="passage.format === 'advertisement' || passage.format === 'notice'" class="w-4 h-4 text-amber-500" />
        <Headphones v-else-if="passage.format === 'listening-script'" class="w-4 h-4 text-purple-500" />
        <FileText v-else class="w-4 h-4 text-indigo-500" />
        <span class="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          {{ formatBadge }}
        </span>
      </div>
      <span v-if="passage.title" class="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
        {{ passage.title }}
      </span>
    </div>

    <div class="p-4 sm:p-5 space-y-4">
      <!-- Email / Memo Header Metadata -->
      <div
        v-if="passage.headerMeta && Object.keys(passage.headerMeta).length"
        class="p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 text-xs space-y-1"
      >
        <div v-for="(val, key) in passage.headerMeta" :key="key" class="flex gap-2">
          <span class="font-semibold text-slate-500 dark:text-slate-400 min-w-[70px]">{{ key }}:</span>
          <span class="text-slate-800 dark:text-slate-200">{{ val }}</span>
        </div>
      </div>

      <!-- Optional Passage Image -->
      <MediaImage
        v-if="passage.image"
        :asset="passage.image"
        :course-record="courseRecord"
        aspect-class="aspect-[16/9] max-h-64"
        zoomable
        @zoom="emit('zoomImage', $event)"
      />

      <!-- Chat Messages Format -->
      <div v-if="passage.chatMessages && passage.chatMessages.length && !hideTranscriptText" class="space-y-2.5">
        <div
          v-for="(msg, idx) in passage.chatMessages"
          :key="idx"
          class="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60"
        >
          <div class="flex items-center justify-between text-xs mb-1">
            <span class="font-semibold text-indigo-600 dark:text-indigo-400">{{ msg.sender }}</span>
            <span v-if="msg.time" class="text-slate-400">{{ msg.time }}</span>
          </div>
          <p class="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
            <WordHighlighter
              :text="msg.textEn"
              :target-words="targetWords"
              :highlight="highlightWords"
              @select-word="emit('selectWord', $event)"
            />
          </p>
          <p v-if="showTranslation && msg.textZh" class="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {{ msg.textZh }}
          </p>
        </div>
      </div>

      <!-- Table Format -->
      <div v-if="passage.tableData && !hideTranscriptText" class="overflow-x-auto">
        <table class="w-full text-xs border-collapse border border-slate-200 dark:border-slate-700">
          <thead>
            <tr class="bg-slate-100 dark:bg-slate-800">
              <th
                v-for="(header, hIdx) in passage.tableData.headers"
                :key="hIdx"
                class="px-3 py-2 text-left font-semibold border border-slate-200 dark:border-slate-700"
              >
                {{ header }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="(row, rIdx) in passage.tableData.rows"
              :key="rIdx"
              class="odd:bg-white even:bg-slate-50/50 dark:odd:bg-slate-900 dark:even:bg-slate-800/40"
            >
              <td
                v-for="(cell, cIdx) in row"
                :key="cIdx"
                class="px-3 py-2 border border-slate-200 dark:border-slate-700"
              >
                <WordHighlighter
                  :text="cell"
                  :target-words="targetWords"
                  :highlight="highlightWords"
                  @select-word="emit('selectWord', $event)"
                />
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Main Passage Text -->
      <div v-if="passage.textEn && !hideTranscriptText" class="space-y-2">
        <p class="text-sm sm:text-[15px] text-slate-800 dark:text-slate-100 leading-relaxed whitespace-pre-line">
          <WordHighlighter
            :text="passage.textEn"
            :target-words="targetWords"
            :highlight="highlightWords"
            @select-word="emit('selectWord', $event)"
          />
        </p>
        <p
          v-if="showTranslation && passage.textZh"
          class="text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed whitespace-pre-line pt-2 border-t border-slate-200/70 dark:border-slate-700/60"
        >
          {{ passage.textZh }}
        </p>
      </div>

      <div
        v-if="hideTranscriptText"
        class="p-4 rounded-lg bg-slate-100 dark:bg-slate-800/80 text-center text-xs text-slate-500 dark:text-slate-400"
      >
        Listening transcript is hidden in Formal Exam Mode. Use the audio player above.
      </div>
    </div>
  </div>
</template>
