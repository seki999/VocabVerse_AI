<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import {
  BookOpen,
  Brain,
  Home,
  Languages,
  Menu,
  Moon,
  Settings,
  Sparkles,
  Sun,
  X
} from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'
import { useVocabularyStore } from '@/stores/vocabulary'

defineProps<{
  booting?: boolean
}>()

const route = useRoute()
const settingsStore = useSettingsStore()
const vocabStore = useVocabularyStore()

const mobileMenuOpen = ref(false)
const t = computed(() => settingsStore.t)
const isDark = computed(() => settingsStore.settings.theme === 'dark')

const navItems = computed(() => [
  { to: '/', label: t.value.nav.dashboard, icon: Home, match: (p: string) => p === '/' },
  {
    to: '/courses',
    label: t.value.nav.courses,
    icon: BookOpen,
    match: (p: string) => p.startsWith('/courses')
  },
  {
    to: '/vocabulary',
    label: t.value.nav.vocabulary,
    icon: Brain,
    badge: vocabStore.dueWords.length,
    match: (p: string) => p.startsWith('/vocabulary')
  },
  {
    to: '/prompt-generator',
    label: t.value.nav.prompt,
    icon: Sparkles,
    match: (p: string) => p.startsWith('/prompt-generator')
  },
  {
    to: '/settings',
    label: t.value.nav.settings,
    icon: Settings,
    match: (p: string) => p.startsWith('/settings')
  }
])

const isImmersivePlayer = computed(() => route.name === 'scene-player')
</script>

<template>
  <div class="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
    <!-- Top Navigation Bar -->
    <header
      class="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/85 dark:bg-slate-950/85 backdrop-blur-md"
    >
      <div class="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3">
          <router-link to="/" class="flex items-center gap-2.5 group focus:outline-none">
            <div
              class="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-sm shadow-indigo-500/25 group-hover:scale-105 transition-transform"
            >
              <span class="text-white font-bold text-lg tracking-tight">V</span>
            </div>
            <div class="leading-tight">
              <div class="font-bold text-base tracking-tight text-slate-900 dark:text-white">
                VocabVerse <span class="text-indigo-600 dark:text-indigo-400">AI</span>
              </div>
              <div class="text-[11px] text-slate-500 dark:text-slate-400 hidden sm:block">
                {{ t.tagline }}
              </div>
            </div>
          </router-link>
        </div>

        <!-- Desktop Navigation -->
        <nav class="hidden md:flex items-center gap-1" aria-label="Main navigation">
          <router-link
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition-colors"
            :class="
              item.match(route.path)
                ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
            "
          >
            <component :is="item.icon" class="w-4 h-4" />
            <span>{{ item.label }}</span>
            <span
              v-if="item.badge && item.badge > 0"
              class="ml-0.5 px-1.5 py-0.5 text-[11px] font-semibold rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300"
            >
              {{ item.badge }}
            </span>
          </router-link>
        </nav>

        <!-- Utility buttons -->
        <div class="flex items-center gap-2">
          <button
            type="button"
            class="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            :aria-label="settingsStore.settings.locale === 'zh' ? 'Switch to English' : '切换为中文'"
            @click="settingsStore.toggleLocale()"
          >
            <Languages class="w-3.5 h-3.5" />
            <span>{{ settingsStore.settings.locale === 'zh' ? 'EN' : '中文' }}</span>
          </button>

          <button
            type="button"
            class="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            :aria-label="isDark ? 'Switch to light mode' : 'Switch to dark mode'"
            @click="settingsStore.toggleTheme()"
          >
            <Sun v-if="isDark" class="w-4 h-4 text-amber-400" />
            <Moon v-else class="w-4 h-4 text-indigo-600" />
          </button>

          <button
            type="button"
            class="md:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
            aria-label="Toggle menu"
            @click="mobileMenuOpen = !mobileMenuOpen"
          >
            <X v-if="mobileMenuOpen" class="w-5 h-5" />
            <Menu v-else class="w-5 h-5" />
          </button>
        </div>
      </div>

      <!-- Mobile Dropdown Menu -->
      <div
        v-if="mobileMenuOpen"
        class="md:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 space-y-1"
      >
        <router-link
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          class="flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium"
          :class="
            item.match(route.path)
              ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
              : 'text-slate-700 dark:text-slate-300'
          "
          @click="mobileMenuOpen = false"
        >
          <span class="flex items-center gap-2.5">
            <component :is="item.icon" class="w-4 h-4" />
            {{ item.label }}
          </span>
          <span
            v-if="item.badge && item.badge > 0"
            class="px-2 py-0.5 text-xs rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300"
          >
            {{ item.badge }}
          </span>
        </router-link>
      </div>
    </header>

    <!-- Main Content -->
    <main
      class="flex-1 w-full mx-auto"
      :class="isImmersivePlayer ? 'max-w-[1440px] px-3 sm:px-6 py-4' : 'max-w-7xl px-4 sm:px-6 py-6 sm:py-8'"
    >
      <div v-if="booting" class="flex items-center justify-center py-24">
        <div class="flex flex-col items-center gap-3 text-slate-500 dark:text-slate-400">
          <div class="w-8 h-8 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
          <p class="text-sm">
            {{ settingsStore.settings.locale === 'zh' ? '正在加载课程与学习记录...' : 'Loading courses and learning data...' }}
          </p>
        </div>
      </div>
      <slot v-else />
    </main>
  </div>
</template>
