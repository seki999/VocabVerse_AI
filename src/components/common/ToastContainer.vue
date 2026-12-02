<script setup lang="ts">
import { useToastStore } from '@/stores/toast'
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-vue-next'

const toast = useToastStore()
</script>

<template>
  <div
    class="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none"
    aria-live="polite"
  >
    <div
      v-for="item in toast.items"
      :key="item.id"
      class="pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-sm backdrop-blur-md transition-all"
      :class="{
        'bg-emerald-950/90 border-emerald-700/60 text-emerald-100': item.type === 'success',
        'bg-slate-900/90 border-slate-700/70 text-slate-100': item.type === 'info',
        'bg-amber-950/90 border-amber-700/60 text-amber-100': item.type === 'warning',
        'bg-rose-950/90 border-rose-700/60 text-rose-100': item.type === 'error'
      }"
    >
      <CheckCircle2 v-if="item.type === 'success'" class="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
      <Info v-else-if="item.type === 'info'" class="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
      <AlertTriangle v-else-if="item.type === 'warning'" class="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
      <XCircle v-else class="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />

      <span class="flex-1 leading-snug">{{ item.text }}</span>

      <button
        type="button"
        class="opacity-70 hover:opacity-100"
        aria-label="Close notification"
        @click="toast.remove(item.id)"
      >
        <X class="w-4 h-4" />
      </button>
    </div>
  </div>
</template>
