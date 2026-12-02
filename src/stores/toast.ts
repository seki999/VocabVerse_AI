import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface ToastMessage {
  id: number
  type: 'success' | 'info' | 'warning' | 'error'
  text: string
}

let nextId = 1

export const useToastStore = defineStore('toast', () => {
  const items = ref<ToastMessage[]>([])

  function push(text: string, type: ToastMessage['type'] = 'info', durationMs = 3500) {
    const id = nextId++
    items.value.push({ id, type, text })
    if (durationMs > 0) {
      setTimeout(() => remove(id), durationMs)
    }
  }

  function remove(id: number) {
    items.value = items.value.filter((t) => t.id !== id)
  }

  return {
    items,
    push,
    remove,
    success: (text: string) => push(text, 'success'),
    info: (text: string) => push(text, 'info'),
    warning: (text: string) => push(text, 'warning', 5000),
    error: (text: string) => push(text, 'error', 6000)
  }
})
