import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type { CourseCoverageReport, CourseIndexFile, StoredCourseRecord } from '@/types'
import { getDb, toPlain } from '@/services/db'
import { revokeCourseObjectUrls } from '@/services/assetResolver'
import {
  importCourseFiles,
  saveCourseToDb,
  type CourseImportOutcome
} from '@/services/courseImporter'
import { validateCourseData } from '@/services/schemaValidator'
import { computeCourseCoverage } from '@/utils/coverage'
import { useVocabularyStore } from './vocabulary'

export const useCoursesStore = defineStore('courses', () => {
  const courseRecords = ref<Record<string, StoredCourseRecord>>({})
  const coverageCache = ref<Record<string, CourseCoverageReport>>({})
  const loading = ref(false)
  const initialized = ref(false)
  const lastSyncError = ref<string | null>(null)

  const coursesList = computed(() =>
    Object.values(courseRecords.value).sort((a, b) =>
      b.course.updatedAt.localeCompare(a.course.updatedAt)
    )
  )

  function getCourseRecord(courseId: string): StoredCourseRecord | undefined {
    return courseRecords.value[courseId]
  }

  function getCoverage(courseId: string): CourseCoverageReport | null {
    if (coverageCache.value[courseId]) {
      return coverageCache.value[courseId]
    }
    const rec = courseRecords.value[courseId]
    if (!rec) return null
    const report = computeCourseCoverage(rec.course)
    coverageCache.value[courseId] = report
    return report
  }

  async function init() {
    if (initialized.value) return
    loading.value = true
    try {
      await loadFromDb()
      await syncPresetCourses()
      initialized.value = true
    } finally {
      loading.value = false
    }
  }

  async function loadFromDb() {
    const db = await getDb()
    const rows = await db.getAll('courses')
    const vocabStore = useVocabularyStore()
    await vocabStore.init()

    const map: Record<string, StoredCourseRecord> = {}
    for (const row of rows) {
      map[row.courseId] = row
      coverageCache.value[row.courseId] = computeCourseCoverage(row.course)
      await vocabStore.syncWordsFromCourse(row.course)
    }
    courseRecords.value = map
  }

  /**
   * Reads `public/courses/index.json` (served at `./courses/index.json`) and imports/updates
   * preset courses into IndexedDB while preserving user favorites & learning records.
   */
  async function syncPresetCourses(): Promise<{ loaded: number; errors: string[] }> {
    const errors: string[] = []
    let loaded = 0
    lastSyncError.value = null

    try {
      const indexUrl = `${import.meta.env.BASE_URL}courses/index.json`
      const indexResp = await fetch(indexUrl)
      if (!indexResp.ok) {
        throw new Error(`HTTP ${indexResp.status} loading courses/index.json`)
      }
      const indexData = (await indexResp.json()) as CourseIndexFile
      const vocabStore = useVocabularyStore()

      for (const entry of indexData.courses || []) {
        try {
          const courseUrl = `${import.meta.env.BASE_URL}courses/${entry.path}`
          const resp = await fetch(courseUrl)
          if (!resp.ok) {
            errors.push(`Failed to fetch ${entry.path} (HTTP ${resp.status})`)
            continue
          }
          const raw = await resp.json()
          const validation = validateCourseData(raw)
          if (!validation.valid || !validation.course) {
            errors.push(`Preset course ${entry.courseId} failed validation.`)
            continue
          }

          const existing = courseRecords.value[validation.course.courseId]
          // Skip overwriting if user explicitly imported a newer local version with same courseId
          if (
            existing &&
            existing.source !== 'preset' &&
            existing.course.updatedAt >= validation.course.updatedAt
          ) {
            continue
          }

          const basePath = `${import.meta.env.BASE_URL}courses/${entry.baseDir}/`
          await saveCourseToDb(validation.course, 'preset', { basePath })
          const db = await getDb()
          const updatedRecord = await db.get('courses', validation.course.courseId)
          if (updatedRecord) {
            courseRecords.value[updatedRecord.courseId] = updatedRecord
            coverageCache.value[updatedRecord.courseId] = computeCourseCoverage(updatedRecord.course)
            await vocabStore.syncWordsFromCourse(updatedRecord.course)
            loaded++
          }
        } catch (err) {
          errors.push(`Error loading preset ${entry.courseId}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      lastSyncError.value = msg
      errors.push(msg)
    }

    return { loaded, errors }
  }

  async function importFiles(files: FileList | File[]): Promise<CourseImportOutcome[]> {
    const outcomes = await importCourseFiles(files)
    const db = await getDb()
    const vocabStore = useVocabularyStore()

    for (const out of outcomes) {
      if (out.success && out.courseId) {
        const rec = await db.get('courses', out.courseId)
        if (rec) {
          courseRecords.value[rec.courseId] = rec
          coverageCache.value[rec.courseId] = computeCourseCoverage(rec.course)
          await vocabStore.syncWordsFromCourse(rec.course)
        }
      }
    }

    return outcomes
  }

  async function toggleFavorite(courseId: string) {
    const rec = courseRecords.value[courseId]
    if (!rec) return
    const updated: StoredCourseRecord = toPlain({ ...rec, favorite: !rec.favorite })
    courseRecords.value[courseId] = updated
    const db = await getDb()
    await db.put('courses', updated)
  }

  async function deleteCourse(courseId: string) {
    const db = await getDb()
    await db.delete('courses', courseId)

    // Delete stored binary assets for this course
    const assetKeys = await db.getAllKeysFromIndex('assets', 'by-course', courseId)
    if (assetKeys.length) {
      const tx = db.transaction('assets', 'readwrite')
      for (const k of assetKeys) {
        await tx.store.delete(k)
      }
      await tx.done
    }

    revokeCourseObjectUrls(courseId)
    delete courseRecords.value[courseId]
    delete coverageCache.value[courseId]
  }

  return {
    courseRecords,
    coverageCache,
    loading,
    initialized,
    lastSyncError,
    coursesList,
    getCourseRecord,
    getCoverage,
    init,
    loadFromDb,
    syncPresetCourses,
    importFiles,
    toggleFavorite,
    deleteCourse
  }
})
