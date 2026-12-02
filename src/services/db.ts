import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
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

export interface StoredAssetRecord {
  key: string // `${courseId}::${normalizedPath}`
  courseId: string
  path: string
  mimeType: string
  blob: Blob
  updatedAt: string
}

export interface VocabVerseDBSchema extends DBSchema {
  courses: {
    key: string
    value: StoredCourseRecord
  }
  assets: {
    key: string
    value: StoredAssetRecord
    indexes: { 'by-course': string }
  }
  vocabulary: {
    key: string
    value: GlobalVocabularyRecord
  }
  sceneProgress: {
    key: string
    value: SceneProgress
    indexes: { 'by-course': string }
  }
  playbackPositions: {
    key: string
    value: PlaybackPosition & { key: string }
  }
  quizAttempts: {
    key: string
    value: QuizAttemptRecord
    indexes: { 'by-course': string }
  }
  savedSentences: {
    key: string
    value: SavedSentence
  }
  dailyLogs: {
    key: string
    value: DailyStudyLog
  }
  settings: {
    key: string
    value: UserSettings & { key: string }
  }
}

const DB_NAME = 'vocabverse-ai-db'
const DB_VERSION = 1

let dbPromise: Promise<IDBPDatabase<VocabVerseDBSchema>> | null = null

export function getDb(): Promise<IDBPDatabase<VocabVerseDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<VocabVerseDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('courses')) {
          db.createObjectStore('courses', { keyPath: 'courseId' })
        }
        if (!db.objectStoreNames.contains('assets')) {
          const assetStore = db.createObjectStore('assets', { keyPath: 'key' })
          assetStore.createIndex('by-course', 'courseId')
        }
        if (!db.objectStoreNames.contains('vocabulary')) {
          db.createObjectStore('vocabulary', { keyPath: 'lemmaKey' })
        }
        if (!db.objectStoreNames.contains('sceneProgress')) {
          const progStore = db.createObjectStore('sceneProgress', { keyPath: 'key' })
          progStore.createIndex('by-course', 'courseId')
        }
        if (!db.objectStoreNames.contains('playbackPositions')) {
          db.createObjectStore('playbackPositions', { keyPath: 'key' })
        }
        if (!db.objectStoreNames.contains('quizAttempts')) {
          const quizStore = db.createObjectStore('quizAttempts', { keyPath: 'id' })
          quizStore.createIndex('by-course', 'courseId')
        }
        if (!db.objectStoreNames.contains('savedSentences')) {
          db.createObjectStore('savedSentences', { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains('dailyLogs')) {
          db.createObjectStore('dailyLogs', { keyPath: 'date' })
        }
        if (!db.objectStoreNames.contains('settings')) {
          db.createObjectStore('settings', { keyPath: 'key' })
        }
      }
    })
  }
  return dbPromise
}

export async function resetDbConnectionForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise
    db.close()
    dbPromise = null
  }
}

export function makeAssetKey(courseId: string, relativePath: string): string {
  const clean = relativePath.replace(/\\/g, '/').replace(/^\.\//, '')
  return `${courseId}::${clean}`
}

/**
 * Strips Vue 3 reactive Proxies before writing JSON-serializable records into IndexedDB,
 * preventing Chromium structuredClone DataCloneError.
 */
export function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
