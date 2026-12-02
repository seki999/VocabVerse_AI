import { describe, expect, it } from 'vitest'
import type { GlobalVocabularyRecord } from '@/types'
import { applySrsReview, computeMasteryStatus, isWordDueForReview } from '@/utils/srs'

function createBaseRecord(): GlobalVocabularyRecord {
  return {
    lemmaKey: 'negotiate',
    lemma: 'negotiate',
    phonetic: '/nɪˈɡoʊ.ʃi.eɪt/',
    partOfSpeech: 'v.',
    meanings: [{ zh: '谈判；协商' }],
    definitionEn: 'To discuss formally to reach an agreement.',
    forms: ['negotiate', 'negotiated'],
    collocations: [],
    courseIds: ['demo-course'],
    sceneKeys: ['demo-course::scene-01-podcast'],
    exposureCount: 0,
    activeRecallCount: 0,
    quizCorrectCount: 0,
    quizWrongCount: 0,
    lastStudiedAt: null,
    nextReviewAt: null,
    srsStepIndex: 0,
    masteryStatus: 'unlearned',
    inReviewQueue: false
  }
}

describe('SRS & Mastery Status Engine', () => {
  it('never marks a word mastered from passive scene exposure alone', () => {
    const rec = createBaseRecord()
    rec.exposureCount = 25 // Watched many scenes passively
    expect(computeMasteryStatus(rec)).toBe('learning')
  })

  it('advances SRS schedule with custom intervals and reaches mastered after repeated accurate recall', () => {
    const intervals = [1, 2, 4, 7, 14, 30]
    let rec = createBaseRecord()
    const baseTime = new Date('2026-12-01T10:00:00Z')

    // 4 consecutive 'good' active recalls
    rec = applySrsReview(rec, 'good', intervals, baseTime)
    expect(rec.srsStepIndex).toBe(1)
    expect(rec.nextReviewAt).toBe('2026-12-03T10:00:00.000Z') // +2 days

    rec = applySrsReview(rec, 'good', intervals, baseTime)
    expect(rec.srsStepIndex).toBe(2)
    expect(rec.masteryStatus).toBe('familiar')

    rec = applySrsReview(rec, 'good', intervals, baseTime)
    rec = applySrsReview(rec, 'good', intervals, baseTime)
    expect(rec.srsStepIndex).toBe(4)
    expect(rec.masteryStatus).toBe('mastered')
  })

  it('resets SRS step on failed recall ("again") and marks due properly', () => {
    const intervals = [1, 2, 4, 7, 14, 30]
    let rec = createBaseRecord()
    rec.srsStepIndex = 3
    rec.activeRecallCount = 2
    rec.quizCorrectCount = 1
    rec.quizWrongCount = 1

    const now = new Date('2026-12-02T10:00:00Z')
    rec = applySrsReview(rec, 'again', intervals, now)
    expect(rec.srsStepIndex).toBe(0)
    expect(rec.masteryStatus).toBe('unfamiliar')
    expect(rec.nextReviewAt).toBe('2026-12-03T10:00:00.000Z')

    expect(isWordDueForReview(rec, new Date('2026-12-02T12:00:00Z'))).toBe(false)
    expect(isWordDueForReview(rec, new Date('2026-12-03T11:00:00Z'))).toBe(true)
  })
})
