<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ImageOff, Maximize2 } from 'lucide-vue-next'
import type { ImageAsset, StoredCourseRecord } from '@/types'
import { resolveImageUrl } from '@/services/assetResolver'
import { normalizeImageAsset } from '@/utils/security'

const props = withDefaults(
  defineProps<{
    asset?: ImageAsset | null
    courseRecord?: Pick<StoredCourseRecord, 'courseId' | 'source' | 'basePath'> | null
    alt?: string
    aspectClass?: string
    zoomable?: boolean
    placeholderTitle?: string
  }>(),
  {
    asset: null,
    courseRecord: null,
    alt: '',
    aspectClass: 'aspect-video',
    zoomable: false,
    placeholderTitle: ''
  }
)

const emit = defineEmits<{
  zoom: [payload: { src: string; alt: string; caption?: string }]
}>()

const resolvedSrc = ref<string | null>(null)
const loadFailed = ref(false)
const resolving = ref(false)

const normalized = computed(() => normalizeImageAsset(props.asset))
const displayAlt = computed(() => normalized.value?.alt || props.alt || props.placeholderTitle || 'Scene visual')
const caption = computed(() => normalized.value?.caption || normalized.value?.captionZh || '')

watch(
  () => [props.asset, props.courseRecord?.courseId, props.courseRecord?.basePath],
  async () => {
    loadFailed.value = false
    resolving.value = true
    try {
      resolvedSrc.value = await resolveImageUrl(props.asset, props.courseRecord)
    } finally {
      resolving.value = false
    }
  },
  { immediate: true }
)

function handleZoom() {
  if (props.zoomable && resolvedSrc.value && !loadFailed.value) {
    emit('zoom', { src: resolvedSrc.value, alt: displayAlt.value, caption: caption.value })
  }
}
</script>

<template>
  <div
    class="relative overflow-hidden rounded-xl bg-slate-200/70 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 group"
    :class="aspectClass"
  >
    <img
      v-if="resolvedSrc && !loadFailed"
      :src="resolvedSrc"
      :alt="displayAlt"
      loading="lazy"
      class="w-full h-full object-cover transition-transform duration-500"
      :class="{ 'cursor-zoom-in group-hover:scale-[1.02]': zoomable }"
      @error="loadFailed = true"
      @click="handleZoom"
    />

    <!-- Subtle loading skeleton while resolving IndexedDB/static path -->
    <div
      v-else-if="resolving"
      class="w-full h-full animate-pulse bg-slate-200 dark:bg-slate-800"
    />

    <!-- Graceful fallback when image missing or failed to load -->
    <div
      v-else
      class="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-slate-100 to-slate-200 dark:from-slate-800 dark:to-slate-900 text-slate-500 dark:text-slate-400"
    >
      <ImageOff class="w-8 h-8 mb-2 opacity-60" />
      <p class="text-sm font-medium line-clamp-2 max-w-xs">
        {{ normalized?.placeholderLabel || placeholderTitle || displayAlt }}
      </p>
      <p class="text-xs opacity-70 mt-1">Visual placeholder</p>
    </div>

    <span
      v-if="normalized?.isPlaceholder && resolvedSrc && !loadFailed"
      class="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-900/70 text-slate-200 backdrop-blur-sm"
    >
      {{ normalized.placeholderLabel || 'Illustration' }}
    </span>

    <button
      v-if="zoomable && resolvedSrc && !loadFailed"
      type="button"
      class="absolute top-2.5 right-2.5 p-2 rounded-lg bg-slate-900/65 text-white opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity hover:bg-slate-900/90"
      aria-label="Zoom image"
      @click.stop="handleZoom"
    >
      <Maximize2 class="w-4 h-4" />
    </button>

    <div
      v-if="caption && resolvedSrc && !loadFailed"
      class="absolute bottom-0 inset-x-0 px-3 py-2 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent text-xs text-slate-100"
    >
      {{ caption }}
    </div>
  </div>
</template>
