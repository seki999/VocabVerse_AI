import type {
  DailyStudyLog,
  GlobalVocabularyRecord,
  PlaybackPosition,
  QuizAttemptRecord,
  SavedSentence,
  SceneProgress,
  StoredCourseRecord,
  UserSettings
} from '@/types'
import { getDb, toPlain } from './db'
import { normalizeImageAsset, normalizeAudioAsset, sanitizeImageSrc, sanitizeAudioSrc } from '@/utils/security'

export interface LearningBackupPayload {
  backupVersion: string
  exportedAt: string
  vocabulary: GlobalVocabularyRecord[]
  sceneProgress: SceneProgress[]
  playbackPositions: Array<PlaybackPosition & { key: string }>
  quizAttempts: QuizAttemptRecord[]
  savedSentences: SavedSentence[]
  dailyLogs: DailyStudyLog[]
  settings: UserSettings | null
}

export async function exportLearningBackup(): Promise<LearningBackupPayload> {
  const db = await getDb()
  const [vocabulary, sceneProgress, playbackPositions, quizAttempts, savedSentences, dailyLogs, settingsRow] =
    await Promise.all([
      db.getAll('vocabulary'),
      db.getAll('sceneProgress'),
      db.getAll('playbackPositions'),
      db.getAll('quizAttempts'),
      db.getAll('savedSentences'),
      db.getAll('dailyLogs'),
      db.get('settings', 'user')
    ])

  let settings: UserSettings | null = null
  if (settingsRow) {
    const { key: _k, ...rest } = settingsRow
    settings = rest
  }

  return {
    backupVersion: '1.0.0',
    exportedAt: new Date().toISOString(),
    vocabulary,
    sceneProgress,
    playbackPositions,
    quizAttempts,
    savedSentences,
    dailyLogs,
    settings
  }
}

export async function restoreLearningBackup(raw: unknown): Promise<{
  vocabularyCount: number
  progressCount: number
  quizCount: number
  savedSentencesCount: number
}> {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid backup JSON file.')
  }
  const payload = raw as Partial<LearningBackupPayload>
  if (!payload.backupVersion || !Array.isArray(payload.vocabulary) || !Array.isArray(payload.sceneProgress)) {
    throw new Error('Backup JSON is missing required fields (backupVersion, vocabulary, sceneProgress).')
  }

  const db = await getDb()

  const tx = db.transaction(
    ['vocabulary', 'sceneProgress', 'playbackPositions', 'quizAttempts', 'savedSentences', 'dailyLogs', 'settings'],
    'readwrite'
  )

  for (const v of payload.vocabulary) {
    if (v && typeof v.lemmaKey === 'string') {
      await tx.objectStore('vocabulary').put(v)
    }
  }
  for (const p of payload.sceneProgress) {
    if (p && typeof p.key === 'string') {
      await tx.objectStore('sceneProgress').put(p)
    }
  }
  for (const pos of payload.playbackPositions || []) {
    if (pos && typeof pos.key === 'string') {
      await tx.objectStore('playbackPositions').put(pos)
    }
  }
  for (const q of payload.quizAttempts || []) {
    if (q && typeof q.id === 'string') {
      await tx.objectStore('quizAttempts').put(q)
    }
  }
  for (const s of payload.savedSentences || []) {
    if (s && typeof s.id === 'string') {
      await tx.objectStore('savedSentences').put(s)
    }
  }
  for (const d of payload.dailyLogs || []) {
    if (d && typeof d.date === 'string') {
      await tx.objectStore('dailyLogs').put(d)
    }
  }
  if (payload.settings) {
    await tx.objectStore('settings').put({ ...payload.settings, key: 'user' })
  }

  await tx.done

  return {
    vocabularyCount: payload.vocabulary.length,
    progressCount: payload.sceneProgress.length,
    quizCount: (payload.quizAttempts || []).length,
    savedSentencesCount: (payload.savedSentences || []).length
  }
}

/**
 * Proactively caches a preset course's JSON & media assets in browser Cache Storage
 * so offline study works even before visiting every scene.
 */
export async function cacheCourseForOffline(record: StoredCourseRecord): Promise<{ cachedUrls: number }> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return { cachedUrls: 0 }
  }
  const cache = await caches.open('vocabverse-courses-cache')
  const urls = new Set<string>()

  const addAsset = (raw: string | null) => {
    if (!raw) return
    if (raw.startsWith('data:') || raw.startsWith('blob:')) return
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      urls.add(raw)
    } else if (record.basePath) {
      const cleanBase = record.basePath.endsWith('/') ? record.basePath : `${record.basePath}/`
      urls.add(`${cleanBase}${raw.replace(/^\.\//, '')}`)
    }
  }

  if (record.basePath) {
    const cleanBase = record.basePath.endsWith('/') ? record.basePath : `${record.basePath}/`
    urls.add(`${cleanBase}course.json`)
  }

  const course = record.course
  addAsset(sanitizeImageSrc(normalizeImageAsset(course.coverImage)?.src))
  for (const w of course.targetWords) {
    addAsset(sanitizeImageSrc(normalizeImageAsset(w.image)?.src))
    addAsset(sanitizeAudioSrc(normalizeAudioAsset(w.audio)?.src))
  }
  for (const s of course.scenes) {
    addAsset(sanitizeImageSrc(normalizeImageAsset(s.coverImage)?.src))
    for (const seg of s.segments) {
      addAsset(sanitizeImageSrc(normalizeImageAsset(seg.image)?.src))
      addAsset(sanitizeAudioSrc(normalizeAudioAsset(seg.audio)?.src))
    }
    for (const p of s.passages) {
      addAsset(sanitizeImageSrc(normalizeImageAsset(p.image)?.src))
      addAsset(sanitizeAudioSrc(normalizeAudioAsset(p.audio)?.src))
    }
    for (const q of s.quizzes) {
      addAsset(sanitizeImageSrc(normalizeImageAsset(q.image)?.src))
      addAsset(sanitizeAudioSrc(normalizeAudioAsset(q.audio)?.src))
    }
  }

  let cachedUrls = 0
  for (const url of urls) {
    try {
      const resp = await fetch(url)
      if (resp.ok) {
        await cache.put(url, resp.clone())
        cachedUrls++
      }
    } catch {
      // Skip unreachable optional assets
    }
  }

  const db = await getDb()
  await db.put('courses', toPlain({ ...record, offlineCached: true }))
  return { cachedUrls }
}
