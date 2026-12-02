import { createRouter, createWebHashHistory } from 'vue-router'

const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'dashboard',
      component: () => import('@/views/DashboardView.vue')
    },
    {
      path: '/courses',
      name: 'courses',
      component: () => import('@/views/CoursesView.vue')
    },
    {
      path: '/courses/:courseId',
      name: 'course-detail',
      component: () => import('@/views/CourseDetailView.vue'),
      props: true
    },
    {
      path: '/courses/:courseId/scenes/:sceneId/play',
      name: 'scene-player',
      component: () => import('@/views/ScenePlayerView.vue'),
      props: true
    },
    {
      path: '/courses/:courseId/scenes/:sceneId/read',
      name: 'scene-reader',
      component: () => import('@/views/SceneReaderView.vue'),
      props: true
    },
    {
      path: '/courses/:courseId/scenes/:sceneId/quiz',
      name: 'scene-quiz',
      component: () => import('@/views/SceneQuizView.vue'),
      props: true
    },
    {
      path: '/vocabulary',
      name: 'vocabulary',
      component: () => import('@/views/VocabularyView.vue')
    },
    {
      path: '/prompt-generator',
      name: 'prompt-generator',
      component: () => import('@/views/PromptGeneratorView.vue')
    },
    {
      path: '/settings',
      name: 'settings',
      component: () => import('@/views/SettingsView.vue')
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/'
    }
  ],
  scrollBehavior() {
    return { top: 0 }
  }
})

export default router
