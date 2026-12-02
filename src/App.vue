<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSettingsStore } from '@/stores/settings'
import { useCoursesStore } from '@/stores/courses'
import { useVocabularyStore } from '@/stores/vocabulary'
import { useLearningStore } from '@/stores/learning'
import AppLayout from '@/components/layout/AppLayout.vue'
import ToastContainer from '@/components/common/ToastContainer.vue'

const settingsStore = useSettingsStore()
const coursesStore = useCoursesStore()
const vocabularyStore = useVocabularyStore()
const learningStore = useLearningStore()

const booting = ref(true)

onMounted(async () => {
  await settingsStore.init()
  await Promise.all([vocabularyStore.init(), learningStore.init()])
  await coursesStore.init()
  booting.value = false
})
</script>

<template>
  <AppLayout :booting="booting">
    <router-view />
  </AppLayout>
  <ToastContainer />
</template>
