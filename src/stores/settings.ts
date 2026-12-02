import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DEFAULT_USER_SETTINGS, type UserSettings } from '@/types'
import { getDb, toPlain } from '@/services/db'
import { getMessages } from '@/utils/i18n'

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<UserSettings>({ ...DEFAULT_USER_SETTINGS })
  const initialized = ref(false)

  const t = computed(() => getMessages(settings.value.locale))

  function applyAppearance() {
    if (typeof document === 'undefined') return
    const html = document.documentElement
    const prefersDark =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches

    const shouldBeDark =
      settings.value.theme === 'dark' || (settings.value.theme === 'system' && prefersDark)

    html.classList.toggle('dark', shouldBeDark)
    html.lang = settings.value.locale === 'zh' ? 'zh-CN' : 'en'
    html.style.fontSize = `${Math.round(16 * settings.value.fontSizeScale)}px`
  }

  async function init() {
    if (initialized.value) return
    try {
      const db = await getDb()
      const saved = await db.get('settings', 'user')
      if (saved) {
        const { key: _k, ...rest } = saved
        settings.value = { ...DEFAULT_USER_SETTINGS, ...rest }
      }
    } catch {
      // Keep defaults
    }
    applyAppearance()
    initialized.value = true
  }

  async function updateSettings(patch: Partial<UserSettings>) {
    settings.value = { ...settings.value, ...patch }
    applyAppearance()
    try {
      const db = await getDb()
      await db.put('settings', toPlain({ ...settings.value, key: 'user' }))
    } catch {
      // Non-fatal
    }
  }

  function toggleTheme() {
    const next = settings.value.theme === 'dark' ? 'light' : 'dark'
    return updateSettings({ theme: next })
  }

  function toggleLocale() {
    const next = settings.value.locale === 'zh' ? 'en' : 'zh'
    return updateSettings({ locale: next })
  }

  return {
    settings,
    initialized,
    t,
    init,
    updateSettings,
    toggleTheme,
    toggleLocale,
    applyAppearance
  }
})
