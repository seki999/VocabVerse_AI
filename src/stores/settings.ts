import { defineStore } from 'pinia'
import { computed, onScopeDispose, ref } from 'vue'
import { DEFAULT_USER_SETTINGS, type UserSettings } from '@/types'
import { getDb, toPlain } from '@/services/db'
import { getMessages } from '@/utils/i18n'

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<UserSettings>({ ...DEFAULT_USER_SETTINGS })
  const initialized = ref(false)

  const t = computed(() => getMessages(settings.value.locale))

  const colorScheme = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : undefined
  const prefersDark = ref(colorScheme?.matches ?? false)
  const isDark = computed(() =>
    settings.value.theme === 'dark' || (settings.value.theme === 'system' && prefersDark.value)
  )

  function onColorSchemeChange(event: MediaQueryListEvent) {
    prefersDark.value = event.matches
    if (settings.value.theme === 'system') applyAppearance()
  }

  colorScheme?.addEventListener?.('change', onColorSchemeChange)
  onScopeDispose(() => colorScheme?.removeEventListener?.('change', onColorSchemeChange))

  function applyAppearance() {
    if (typeof document === 'undefined') return
    const html = document.documentElement
    html.classList.toggle('dark', isDark.value)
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
    const next = isDark.value ? 'light' : 'dark'
    return updateSettings({ theme: next })
  }

  function toggleLocale() {
    const next = settings.value.locale === 'zh' ? 'en' : 'zh'
    return updateSettings({ locale: next })
  }

  return {
    settings,
    initialized,
    isDark,
    t,
    init,
    updateSettings,
    toggleTheme,
    toggleLocale,
    applyAppearance
  }
})
