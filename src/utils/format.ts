import type { DailyStudyLog, Scene, UiLocale } from '@/types'

export function formatDuration(seconds: number, locale: UiLocale = 'zh'): string {
  const total = Math.max(0, Math.round(seconds))
  const hours = Math.floor(total / 3600)
  const mins = Math.floor((total % 3600) / 60)
  const secs = total % 60

  if (locale === 'zh') {
    if (hours > 0) return `${hours}小时${mins}分`
    if (mins > 0) return secs > 0 && mins < 10 ? `${mins}分${secs}秒` : `${mins}分钟`
    return `${secs}秒`
  }

  if (hours > 0) return `${hours}h ${mins}m`
  if (mins > 0) return secs > 0 && mins < 10 ? `${mins}m ${secs}s` : `${mins}m`
  return `${secs}s`
}

export function formatClock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

export function formatPercent(ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) return '—'
  return `${Math.round(ratio * 100)}%`
}

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function formatShortDate(iso: string | null | undefined, locale: UiLocale = 'zh'): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(locale === 'zh' ? 'zh-CN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  })
}

export function calculateStudyStreak(logs: DailyStudyLog[], today: Date = new Date()): number {
  const activeDates = new Set(
    logs
      .filter(
        (l) =>
          l.studySeconds > 0 ||
          l.segmentsCompleted > 0 ||
          l.reviewsCompleted > 0 ||
          l.quizzesCompleted > 0
      )
      .map((l) => l.date)
  )

  if (activeDates.size === 0) return 0

  let streak = 0
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate())

  // If user hasn't studied yet today, check if yesterday keeps the streak alive
  const todayKey = getLocalDateKey(cursor)
  if (!activeDates.has(todayKey)) {
    cursor.setDate(cursor.getDate() - 1)
    if (!activeDates.has(getLocalDateKey(cursor))) {
      return 0
    }
  }

  while (activeDates.has(getLocalDateKey(cursor))) {
    streak++
    cursor.setDate(cursor.getDate() - 1)
  }

  return streak
}

export function isToeicScene(scene: Scene): boolean {
  return Boolean(
    scene.isToeicExam ||
      scene.type.toLowerCase() === 'toeic-mock-exam' ||
      scene.type.toLowerCase() === 'toeic'
  )
}

export function getSceneTypeLabel(scene: Scene, locale: UiLocale = 'zh'): string {
  if (locale === 'zh' && scene.typeLabelZh) return scene.typeLabelZh
  if (locale === 'en' && scene.typeLabel) return scene.typeLabel
  if (scene.typeLabelZh && locale === 'zh') return scene.typeLabelZh
  if (scene.typeLabel) return scene.typeLabel
  // Dynamically humanize any custom AI-generated type slug
  return scene.type
    .split(/[-_]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}
