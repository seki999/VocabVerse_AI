<script setup lang="ts">
import { computed, ref } from 'vue'
import { wordModels, type WordPart } from '@/utils/wordModels'

const props = defineProps<{ lemma: string; isZh: boolean }>()
const model = computed(() => {
  const lemma = props.lemma.toLowerCase()
  return Object.hasOwn(wordModels, lemma) ? wordModels[lemma] : undefined
})
const pitch = ref(-27)
const yaw = ref(-34)
const assembled = ref(false)
const selected = ref<number | null>(null)
let pointer: { id: number; x: number; y: number } | null = null

function grab(e: PointerEvent) {
  if (e.button !== 0) return
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
}
function drag(e: PointerEvent) {
  if (pointer?.id !== e.pointerId) return
  yaw.value += (e.clientX - pointer.x) * 0.65
  pitch.value = Math.max(-85, Math.min(85, pitch.value - (e.clientY - pointer.y) * 0.65))
  pointer = { id: e.pointerId, x: e.clientX, y: e.clientY }
}

function partStyle(part: WordPart) {
  const [w, h, d] = part.size
  const [x, y, z] = part.place.map((value, index) =>
    value + (assembled.value ? 0 : part.startOffset?.[index] ?? 0)
  )
  return { '--w': w + 'px', '--h': h + 'px', '--d': d + 'px', '--color': part.color,
    transform: `translate3d(${x}px, ${y}px, ${z}px) scale(${assembled.value && part.disappearsOnPlay ? 0 : 1})` }
}
</script>

<template>
  <section v-if="model" class="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-slate-700" :aria-label="isZh ? '3D 单词讲解' : '3D word demonstration'">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h3 class="text-lg sm:text-xl font-semibold">{{ isZh ? '3D 单词讲解' : '3D word demonstration' }}</h3>
      <span class="text-sm sm:text-base text-slate-500">{{ isZh ? '拖动旋转 · 点击部件名称查看位置' : 'Drag to rotate · Select a part to highlight it' }}</span>
    </div>
    <div class="viewport touch-none cursor-grab overflow-hidden rounded-xl bg-slate-950 active:cursor-grabbing"
      aria-hidden="true" @pointerdown="grab" @pointermove="drag" @lostpointercapture="pointer = null">
      <div class="model" :style="{ transform: `rotateX(${pitch}deg) rotateY(${yaw}deg)` }">
        <div v-for="(part, index) in model.parts" :key="part.en" class="part"
          :class="{ dim: selected !== null && selected !== index }" :style="partStyle(part)">
          <div v-for="side in ['front','back','right','left','top','bottom']" :key="side" class="face" :class="side" />
        </div>
      </div>
    </div>
    <div class="flex flex-wrap gap-2 text-base sm:text-lg">
      <button type="button" class="rounded-lg bg-indigo-600 px-3 py-1.5 text-white" @click="assembled = !assembled">
        {{ assembled ? (isZh ? '返回起始状态' : 'Return to start') : (isZh ? '播放演示' : 'Play demonstration') }}
      </button>
      <button type="button" class="control" :aria-label="isZh ? '向左旋转' : 'Rotate left'" @click="yaw -= 30">↶</button>
      <button type="button" class="control" :aria-label="isZh ? '向右旋转' : 'Rotate right'" @click="yaw += 30">↷</button>
      <button type="button" class="control" @click="pitch = -27; yaw = -34; selected = null">{{ isZh ? '重置视角' : 'Reset view' }}</button>
    </div>
    <div class="flex flex-wrap gap-2 text-sm sm:text-base">
      <button v-for="(part, index) in model.parts" :key="part.en" type="button" class="control inline-flex items-center gap-1.5"
        :aria-pressed="selected === index" @click="selected = selected === index ? null : index">
        <span class="size-2.5 rounded-full" :style="{ background: part.color }" />
        {{ isZh ? part.zh : part.en }}
      </button>
    </div>
    <p class="text-base sm:text-lg text-slate-700 dark:text-slate-200">{{ isZh ? model.zh : model.en }}</p>
  </section>
</template>

<style scoped>
.viewport { height: 235px; perspective: 550px; position: relative; background-image: radial-gradient(ellipse at center,#1e3a57,#020617 78%); }
.model { position: absolute; left: 50%; top: 50%; transform-style: preserve-3d; }
.part { position: absolute; transform-style: preserve-3d; transition: transform 800ms ease; }
.face { position: absolute; left: 0; top: 0; border: 1px solid #0f172a55; background: var(--color); backface-visibility: hidden; }
.front,.back { width: var(--w); height: var(--h); }
.front { transform: translate(-50%,-50%) translateZ(calc(var(--d) / 2)); }
.back { transform: translate(-50%,-50%) rotateY(180deg) translateZ(calc(var(--d) / 2)); filter: brightness(.75); }
.right,.left { width: var(--d); height: var(--h); filter: brightness(.77); }
.right { transform: translate(-50%,-50%) rotateY(90deg) translateZ(calc(var(--w) / 2)); }
.left { transform: translate(-50%,-50%) rotateY(-90deg) translateZ(calc(var(--w) / 2)); }
.top,.bottom { width: var(--w); height: var(--d); }
.top { transform: translate(-50%,-50%) rotateX(90deg) translateZ(calc(var(--h) / 2)); filter: brightness(1.12); }
.bottom { transform: translate(-50%,-50%) rotateX(-90deg) translateZ(calc(var(--h) / 2)); filter: brightness(.68); }
.dim .face { opacity: .22; }
.control { border: 1px solid #94a3b87a; border-radius: .5rem; padding: .25rem .65rem; }
.control[aria-pressed="true"] { outline: 2px solid #818cf8; }
@media (prefers-reduced-motion: reduce) { .part { transition: none; } }
</style>
