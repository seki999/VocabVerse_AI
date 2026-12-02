import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  DailyStudyLog,
  PlaybackPosition,
  QuizAttemptRecord,
  SavedSentence,
  SceneProgress
} from '@/types'
import { getDb, toPlain } from '@/services/db'
import { calculateStudyStreak, getLocalDateKey } from '@/utils/format'

export const useLearningStore = defineStore('learning', () => {
  const sceneProgressMap = ref<Record<string, SceneProgress>>({})
  const playbackPositions = ref<Record<string, PlaybackPosition>>({})
  const lastPlaybackPosition = ref<PlaybackPosition | null>(null)
  const quizAttempts = ref<QuizAttemptRecord[]>([])
  const savedSentences = ref<Record<string, SavedSentence>>({})
  const dailyLogs = ref<Record<string, DailyStudyLog>>({})
  const initialized = ref(false)

  const totalStudySeconds = computed(() =>
    Object.values(dailyLogs.value).reduce((sum, l) => sum + l.studySeconds, 0)
  )

  const studyStreakDays = computed(() => calculateStudyStreak(Object.values(dailyLogs.value)))

  const toeicAttempts = computed(() => quizAttempts.value.filter((a) => a.isToeic))

  const averageToeicAccuracy = computed<number | null>(() => {
    const attempts = toeicAttempts.value.filter((a) => a.totalGradable > 0)
    if (!attempts.length) return null
    const totalCorrect = attempts.reduce((s, a) => s + a.correctCount, 0)
    const totalGradable = attempts.reduce((s, a) => s + a.totalGradable, 0)
    return totalGradable > 0 ? totalCorrect / totalGradable : null
  })

  const savedSentenceList = computed(() =>
    Object.values(savedSentences.value).sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  )

  async function init() {
    if (initialized.value) return
    const db = await getDb()
    const [progressRows, posRows, attemptsRows, sentenceRows, logRows] = await Promise.all([
      db.getAll('sceneProgress'),
      db.getAll('playbackPositions'),
      db.getAll('quizAttempts'),
      db.getAll('savedSentences'),
      db.getAll('dailyLogs')
    ])

    const pMap: Record<string, SceneProgress> = {}
    for (const p of progressRows) pMap[p.key] = p
    sceneProgressMap.value = pMap

    const posMap: Record<string, PlaybackPosition> = {}
    for (const row of posRows) {
      const { key, ...pos } = row
      if (key === '__last__') {
        lastPlaybackPosition.value = pos
      } else {
        posMap[key] = pos
      }
    }
    playbackPositions.value = posMap

    quizAttempts.value = attemptsRows.sort((a, b) => b.completedAt.localeCompare(a.completedAt))

    const sMap: Record<string, SavedSentence> = {}
    for (const s of sentenceRows) sMap[s.id] = s
    savedSentences.value = sMap

    const dMap: Record<string, DailyStudyLog> = {}
    for (const l of logRows) dMap[l.date] = l
    dailyLogs.value = dMap

    initialized.value = true
  }

  async function reloadFromDb() {
    initialized.value = false
    await init()
  }

  function getSceneProgress(courseId: string, sceneId: string): SceneProgress | undefined {
    return sceneProgressMap.value[`${courseId}::${sceneId}`]
  }

  function getCourseProgressPercent(courseId: string, totalScenes: number): number {
    if (totalScenes <= 0) return 0
    let sum = 0
    for (const prog of Object.values(sceneProgressMap.value)) {
      if (prog.courseId !== courseId) continue
      if (prog.completed) {
        sum += 1
      } else if (prog.totalSegments > 0) {
        sum += Math.min(1, prog.completedSegmentIds.length / prog.totalSegments)
      } else if (prog.bestQuizAccuracy !== null || prog.bestToeicAccuracy !== null) {
        sum += 1
      }
    }
    return Math.min(1, sum / totalScenes)
  }

  async function logDailyActivity(delta: {
    studySeconds?: number
    segmentsCompleted?: number
    reviewsCompleted?: number
    quizzesCompleted?: number
  }) {
    const date = getLocalDateKey()
    const existing = dailyLogs.value[date] || {
      date,
      studySeconds: 0,
      segmentsCompleted: 0,
      reviewsCompleted: 0,
      quizzesCompleted: 0
    }

    const updated: DailyStudyLog = {
      date,
      studySeconds: existing.studySeconds + (delta.studySeconds || 0),
      segmentsCompleted: existing.segmentsCompleted + (delta.segmentsCompleted || 0),
      reviewsCompleted: existing.reviewsCompleted + (delta.reviewsCompleted || 0),
      quizzesCompleted: existing.quizzesCompleted + (delta.quizzesCompleted || 0)
    }

    dailyLogs.value[date] = toPlain(updated)
    const db = await getDb()
    await db.put('dailyLogs', toPlain(updated))
  }

  async function savePlaybackPosition(pos: Omit<PlaybackPosition, 'updatedAt'>) {
    const full: PlaybackPosition = toPlain({
      ...pos,
      updatedAt: new Date().toISOString()
    })
    playbackPositions.value[pos.courseId] = full
    lastPlaybackPosition.value = full

    const db = await getDb()
    const tx = db.transaction('playbackPositions', 'readwrite')
    await tx.store.put(toPlain({ ...full, key: pos.courseId }))
    await tx.store.put(toPlain({ ...full, key: '__last__' }))
    await tx.done
  }

  async function markSegmentStudied(
    courseId: string,
    sceneId: string,
    segmentId: string,
    segmentIndex: number,
    totalSegments: number,
    studySecondsIncrement = 5
  ) {
    const key = `${courseId}::${sceneId}`
    const existing = sceneProgressMap.value[key] || {
      key,
      courseId,
      sceneId,
      completedSegmentIds: [],
      totalSegments,
      completed: false,
      lastSegmentIndex: 0,
      readingProgressPercent: 0,
      bestQuizAccuracy: null,
      bestToeicAccuracy: null,
      attemptsCount: 0,
      studySeconds: 0,
      lastStudiedAt: new Date().toISOString()
    }

    const isNewSegment = !existing.completedSegmentIds.includes(segmentId)
    const completedIds = isNewSegment
      ? [...existing.completedSegmentIds, segmentId]
      : existing.completedSegmentIds

    const ratio = totalSegments > 0 ? completedIds.length / totalSegments : 1
    const updated: SceneProgress = {
      ...existing,
      totalSegments,
      completedSegmentIds: completedIds,
      lastSegmentIndex: segmentIndex,
      readingProgressPercent: Math.max(existing.readingProgressPercent, Math.round(ratio * 100)),
      completed: existing.completed || (totalSegments > 0 && completedIds.length >= totalSegments),
      studySeconds: existing.studySeconds + studySecondsIncrement,
      lastStudiedAt: new Date().toISOString()
    }

    const plainUpdated = toPlain(updated)
    sceneProgressMap.value[key] = plainUpdated
    const db = await getDb()
    await db.put('sceneProgress', plainUpdated)
    await logDailyActivity({
      studySeconds: studySecondsIncrement,
      segmentsCompleted: isNewSegment ? 1 : 0
    })
  }

  async function saveReadingProgress(courseId: string, sceneId: string, percent: number, totalSegments: number) {
    const key = `${courseId}::${sceneId}`
    const existing = sceneProgressMap.value[key] || {
      key,
      courseId,
      sceneId,
      completedSegmentIds: [],
      totalSegments,
      completed: false,
      lastSegmentIndex: 0,
      readingProgressPercent: 0,
      bestQuizAccuracy: null,
      bestToeicAccuracy: null,
      attemptsCount: 0,
      studySeconds: 0,
      lastStudiedAt: new Date().toISOString()
    }

    const clamped = Math.min(100, Math.max(0, Math.round(percent)))
    const updated: SceneProgress = toPlain({
      ...existing,
      readingProgressPercent: Math.max(existing.readingProgressPercent, clamped),
      completed: existing.completed || clamped >= 95,
      lastStudiedAt: new Date().toISOString()
    })
    sceneProgressMap.value[key] = updated
    const db = await getDb()
    await db.put('sceneProgress', updated)
  }

  async function recordQuizAttempt(attempt: QuizAttemptRecord) {
    const plainAttempt = toPlain(attempt)
    quizAttempts.value = [plainAttempt, ...quizAttempts.value]
    const db = await getDb()
    await db.put('quizAttempts', plainAttempt)

    const key = `${plainAttempt.courseId}::${plainAttempt.sceneId}`
    const existing = sceneProgressMap.value[key] || {
      key,
      courseId: plainAttempt.courseId,
      sceneId: plainAttempt.sceneId,
      completedSegmentIds: [],
      totalSegments: 0,
      completed: false,
      lastSegmentIndex: 0,
      readingProgressPercent: 0,
      bestQuizAccuracy: null,
      bestToeicAccuracy: null,
      attemptsCount: 0,
      studySeconds: 0,
      lastStudiedAt: plainAttempt.completedAt
    }

    const updated: SceneProgress = toPlain({
      ...existing,
      attemptsCount: existing.attemptsCount + 1,
      studySeconds: existing.studySeconds + Math.max(10, plainAttempt.durationSeconds),
      bestQuizAccuracy: !plainAttempt.isToeic
        ? Math.max(existing.bestQuizAccuracy ?? 0, plainAttempt.accuracy)
        : existing.bestQuizAccuracy,
      bestToeicAccuracy: plainAttempt.isToeic
        ? Math.max(existing.bestToeicAccuracy ?? 0, plainAttempt.accuracy)
        : existing.bestToeicAccuracy,
      completed: existing.completed || plainAttempt.isToeic || plainAttempt.accuracy >= 0.6,
      lastStudiedAt: plainAttempt.completedAt
    })
    sceneProgressMap.value[key] = updated
    await db.put('sceneProgress', updated)

    await logDailyActivity({
      studySeconds: Math.max(15, plainAttempt.durationSeconds),
      quizzesCompleted: 1
    })
  }

  async function toggleSavedSentence(payload: Omit<SavedSentence, 'id' | 'savedAt'>): Promise<boolean> {
    const id = `${payload.courseId}::${payload.sceneId}::${payload.segmentId}`
    const db = await getDb()
    if (savedSentences.value[id]) {
      delete savedSentences.value[id]
      await db.delete('savedSentences', id)
      return false
    } else {
      const record: SavedSentence = toPlain({
        ...payload,
        id,
        savedAt: new Date().toISOString()
      })
      savedSentences.value[id] = record
      await db.put('savedSentences', record)
      return true
    }
  }

  function isSentenceSaved(courseId: string, sceneId: string, segmentId: string): boolean {
    return Boolean(savedSentences.value[`${courseId}::${sceneId}::${segmentId}`])
  }

  return {
    sceneProgressMap,
    playbackPositions,
    lastPlaybackPosition,
    quizAttempts,
    savedSentences,
    dailyLogs,
    initialized,
    totalStudySeconds,
    studyStreakDays,
    toeicAttempts,
    averageToeicAccuracy,
    savedSentenceList,
    init,
    reloadFromDb,
    getSceneProgress,
    getCourseProgressPercent,
    logDailyActivity,
    savePlaybackPosition,
    markSegmentStudied,
    saveReadingProgress,
    recordQuizAttempt,
    toggleSavedSentence,
    isSentenceSaved
  }
})
