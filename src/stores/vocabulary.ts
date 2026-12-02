import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import type {
  Course,
  GlobalVocabularyRecord,
  MasteryStatus,
  RecallQuality,
  VocabularyOccurrenceRef
} from '@/types'
import { getDb, toPlain } from '@/services/db'
import {
  applySrsReview,
  computeMasteryStatus,
  DEFAULT_SRS_INTERVALS,
  isWordDueForReview,
  normalizeLemmaKey
} from '@/utils/srs'
import { normalizeImageAsset } from '@/utils/security'

export const useVocabularyStore = defineStore('vocabulary', () => {
  const records = ref<Record<string, GlobalVocabularyRecord>>({})
  const initialized = ref(false)

  const allWords = computed(() =>
    Object.values(records.value).sort((a, b) => a.lemma.localeCompare(b.lemma))
  )

  const dueWords = computed(() => {
    const now = new Date()
    return allWords.value.filter((w) => isWordDueForReview(w, now))
  })

  const masteredCount = computed(
    () => allWords.value.filter((w) => w.masteryStatus === 'mastered').length
  )

  const learnedCount = computed(
    () => allWords.value.filter((w) => w.masteryStatus !== 'unlearned').length
  )

  const unmasteredWords = computed(() =>
    allWords.value.filter((w) => w.masteryStatus !== 'mastered')
  )

  async function init() {
    if (initialized.value) return
    const db = await getDb()
    const rows = await db.getAll('vocabulary')
    const map: Record<string, GlobalVocabularyRecord> = {}
    for (const row of rows) {
      map[row.lemmaKey] = row
    }
    records.value = map
    initialized.value = true
  }

  async function reloadFromDb() {
    initialized.value = false
    await init()
  }

  function getByLemma(lemma: string): GlobalVocabularyRecord | undefined {
    return records.value[normalizeLemmaKey(lemma)]
  }

  /**
   * Registers/merges all targetWords from a course into the global vocabulary bank
   * WITHOUT overwriting existing user progress/SRS state.
   */
  async function syncWordsFromCourse(course: Course) {
    const db = await getDb()
    const tx = db.transaction('vocabulary', 'readwrite')

    for (const w of course.targetWords) {
      const key = normalizeLemmaKey(w.lemma)
      const existing = records.value[key] || (await tx.store.get(key))

      const relatedScenes = course.scenes
        .filter((s) => s.targetWordIds.includes(w.id) || s.segments.some((seg) => seg.targetWordIds.includes(w.id)))
        .map((s) => `${course.courseId}::${s.id}`)

      const img = normalizeImageAsset(w.image)

      if (existing) {
        const courseIds = Array.from(new Set([...existing.courseIds, course.courseId]))
        const sceneKeys = Array.from(new Set([...existing.sceneKeys, ...relatedScenes]))
        const forms = Array.from(new Set([...existing.forms, ...(w.forms || [])]))
        const updated: GlobalVocabularyRecord = {
          ...existing,
          phonetic: existing.phonetic || w.phonetic,
          partOfSpeech: existing.partOfSpeech || w.partOfSpeech,
          meanings: existing.meanings.length ? existing.meanings : w.meanings,
          definitionEn: existing.definitionEn || w.definitionEn,
          forms,
          collocations: existing.collocations.length ? existing.collocations : w.collocations,
          imageSrc: existing.imageSrc || img?.src || null,
          imageCourseId: existing.imageCourseId || (img?.src ? course.courseId : null),
          courseIds,
          sceneKeys
        }
        const plainUpdated = toPlain(updated)
        records.value[key] = plainUpdated
        await tx.store.put(plainUpdated)
      } else {
        const created: GlobalVocabularyRecord = toPlain({
          lemmaKey: key,
          lemma: w.lemma,
          phonetic: w.phonetic,
          partOfSpeech: w.partOfSpeech,
          meanings: w.meanings,
          definitionEn: w.definitionEn,
          forms: Array.from(new Set([w.lemma, ...(w.forms || [])])),
          collocations: w.collocations || [],
          imageSrc: img?.src || null,
          imageCourseId: img?.src ? course.courseId : null,
          courseIds: [course.courseId],
          sceneKeys: relatedScenes,
          exposureCount: 0,
          activeRecallCount: 0,
          quizCorrectCount: 0,
          quizWrongCount: 0,
          lastStudiedAt: null,
          nextReviewAt: null,
          srsStepIndex: 0,
          masteryStatus: 'unlearned',
          inReviewQueue: false
        })
        records.value[key] = created
        await tx.store.put(created)
      }
    }

    await tx.done
  }

  /**
   * Records passive exposure (e.g. hearing/reading a segment containing the word).
   * Explicitly does NOT mark a word as 'mastered' — only advances 'unlearned' -> 'learning'.
   */
  async function recordExposure(lemmas: string[]) {
    if (!lemmas.length) return
    const db = await getDb()
    const tx = db.transaction('vocabulary', 'readwrite')
    const now = new Date().toISOString()

    for (const lemma of lemmas) {
      const key = normalizeLemmaKey(lemma)
      const rec = records.value[key]
      if (!rec) continue
      const updated: GlobalVocabularyRecord = {
        ...rec,
        exposureCount: rec.exposureCount + 1,
        lastStudiedAt: now,
        inReviewQueue: true,
        nextReviewAt: rec.nextReviewAt || now
      }
      updated.masteryStatus = computeMasteryStatus(updated)
      const plain = toPlain(updated)
      records.value[key] = plain
      await tx.store.put(plain)
    }
    await tx.done
  }

  async function recordQuizResult(lemmas: string[], isCorrect: boolean, intervalsDays = DEFAULT_SRS_INTERVALS) {
    if (!lemmas.length) return
    const db = await getDb()
    const tx = db.transaction('vocabulary', 'readwrite')
    const now = new Date()

    for (const lemma of lemmas) {
      const key = normalizeLemmaKey(lemma)
      const rec = records.value[key]
      if (!rec) continue
      const updated = toPlain(applySrsReview(rec, isCorrect ? 'good' : 'again', intervalsDays, now))
      records.value[key] = updated
      await tx.store.put(updated)
    }
    await tx.done
  }

  async function recordActiveRecall(lemma: string, quality: RecallQuality, intervalsDays = DEFAULT_SRS_INTERVALS) {
    const key = normalizeLemmaKey(lemma)
    const rec = records.value[key]
    if (!rec) return
    const updated = toPlain(applySrsReview(rec, quality, intervalsDays, new Date()))
    records.value[key] = updated
    const db = await getDb()
    await db.put('vocabulary', updated)
  }

  async function toggleReviewQueue(lemma: string, forceInQueue?: boolean) {
    const key = normalizeLemmaKey(lemma)
    const rec = records.value[key]
    if (!rec) return
    const nextInQueue = forceInQueue ?? !rec.inReviewQueue
    const updated: GlobalVocabularyRecord = toPlain({
      ...rec,
      inReviewQueue: nextInQueue,
      nextReviewAt: nextInQueue ? rec.nextReviewAt || new Date().toISOString() : rec.nextReviewAt
    })
    records.value[key] = updated
    const db = await getDb()
    await db.put('vocabulary', updated)
  }

  async function setManualMastery(lemma: string, status: MasteryStatus) {
    const key = normalizeLemmaKey(lemma)
    const rec = records.value[key]
    if (!rec) return
    const updated: GlobalVocabularyRecord = toPlain({
      ...rec,
      masteryStatus: status,
      inReviewQueue: status !== 'mastered',
      lastStudiedAt: new Date().toISOString()
    })
    records.value[key] = updated
    const db = await getDb()
    await db.put('vocabulary', updated)
  }

  /**
   * Finds real example sentences for a word across all loaded courses.
   */
  function findExamplesAcrossCourses(
    lemma: string,
    courses: Course[],
    excludeSceneKey?: string
  ): VocabularyOccurrenceRef[] {
    const key = normalizeLemmaKey(lemma)
    const results: VocabularyOccurrenceRef[] = []

    for (const course of courses) {
      const targetWord = course.targetWords.find((w) => normalizeLemmaKey(w.lemma) === key)
      if (!targetWord) continue

      for (const scene of course.scenes) {
        const sceneKey = `${course.courseId}::${scene.id}`
        if (excludeSceneKey && sceneKey === excludeSceneKey) continue

        for (const seg of scene.segments) {
          if (seg.targetWordIds.includes(targetWord.id)) {
            results.push({
              courseId: course.courseId,
              courseTitle: course.title,
              sceneId: scene.id,
              sceneTitle: scene.title,
              segmentId: seg.id,
              exampleEn: seg.textEn,
              exampleZh: seg.textZh
            })
            break
          }
        }
      }
    }
    return results
  }

  return {
    records,
    initialized,
    allWords,
    dueWords,
    masteredCount,
    learnedCount,
    unmasteredWords,
    init,
    reloadFromDb,
    getByLemma,
    syncWordsFromCourse,
    recordExposure,
    recordQuizResult,
    recordActiveRecall,
    toggleReviewQueue,
    setManualMastery,
    findExamplesAcrossCourses
  }
})
