<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { X, Maximize2 } from 'lucide-vue-next'

const props = defineProps<{
  open: boolean
  src: string
  alt?: string
  caption?: string
}>()

const emit = defineEmits<{
  close: []
}>()

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && props.open) {
    emit('close')
  }
}

function toggleNativeFullscreen() {
  const el = document.getElementById('vv-lightbox-img')
  if (!el) return
  if (document.fullscreenElement) {
    void document.exitFullscreen()
  } else {
    void el.requestFullscreen?.()
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onUnmounted(() => window.removeEventListener('keydown', onKeydown))
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/90 backdrop-blur-sm p-4 sm:p-8"
      role="dialog"
      aria-modal="true"
      @click.self="emit('close')"
    >
      <div class="relative max-w-5xl w-full flex flex-col items-center gap-3">
        <div class="w-full flex items-center justify-end gap-2">
          <button
            type="button"
            class="p-2 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
            aria-label="Fullscreen image"
            @click="toggleNativeFullscreen"
          >
            <Maximize2 class="w-5 h-5" />
          </button>
          <button
            type="button"
            class="p-2 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
            aria-label="Close image preview"
            @click="emit('close')"
          >
            <X class="w-5 h-5" />
          </button>
        </div>

        <img
          id="vv-lightbox-img"
          :src="src"
          :alt="alt || 'Preview'"
          class="max-h-[80vh] max-w-full rounded-xl shadow-2xl object-contain bg-slate-900"
        />

        <p v-if="caption || alt" class="text-sm text-slate-200 text-center max-w-2xl">
          {{ caption || alt }}
        </p>
      </div>
    </div>
  </Teleport>
</template>
