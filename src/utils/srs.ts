import type { GlobalVocabularyRecord, MasteryStatus, RecallQuality } from '@/types'

export const DEFAULT_SRS_INTERVALS = [1, 2, 4, 7, 14, 30]

export function normalizeLemmaKey(lemma: string): string {
  return lemma.trim().toLowerCase()
}

export function addDaysIso(baseDate: Date, days: number): string {
  const next = new Date(baseDate.getTime())
  next.setDate(next.getDate() + days)
  return next.toISOString()
}

export function isWordDueForReview(record: GlobalVocabularyRecord, now: Date = new Date()): boolean {
  if (record.masteryStatus === 'unlearned' && !record.inReviewQueue) {
    return false
  }
  if (!record.nextReviewAt) {
    return record.inReviewQueue || record.masteryStatus !== 'unlearned'
  }
  return new Date(record.nextReviewAt).getTime() <= now.getTime()
}

/**
 * Computes mastery status strictly from active recall and quiz performance.
 * Viewing a scene (exposureCount > 0) alone NEVER grants 'mastered' or 'familiar'.
 */
export function computeMasteryStatus(record: Pick<
  GlobalVocabularyRecord,
  'exposureCount' | 'activeRecallCount' | 'quizCorrectCount' | 'quizWrongCount' | 'srsStepIndex'
>): MasteryStatus {
  const totalTested = record.activeRecallCount + record.quizCorrectCount + record.quizWrongCount

  if (record.exposureCount === 0 && totalTested === 0) {
    return 'unlearned'
  }

  // Passive exposure alone only moves a word to 'learning'
  if (totalTested === 0) {
    return 'learning'
  }

  const successes = record.quizCorrectCount
  const failures = record.quizWrongCount
  const totalQuizAndRecall = successes + failures
  const accuracy = totalQuizAndRecall > 0 ? successes / totalQuizAndRecall : 0

  if (record.srsStepIndex >= 4 && record.activeRecallCount >= 3 && accuracy >= 0.85) {
    return 'mastered'
  }
  if (record.srsStepIndex >= 2 && totalTested >= 2 && accuracy >= 0.7) {
    return 'familiar'
  }
  if (failures > successes || (totalQuizAndRecall >= 2 && accuracy < 0.5)) {
    return 'unfamiliar'
  }
  return 'learning'
}

/**
 * Applies a spaced repetition review result to a vocabulary record.
 */
export function applySrsReview(
  record: GlobalVocabularyRecord,
  quality: RecallQuality,
  intervalsDays: number[] = DEFAULT_SRS_INTERVALS,
  now: Date = new Date()
): GlobalVocabularyRecord {
  const validIntervals =
    intervalsDays.length > 0 && intervalsDays.every((d) => Number.isFinite(d) && d > 0)
      ? intervalsDays
      : DEFAULT_SRS_INTERVALS

  let nextStep = record.srsStepIndex
  let correctInc = 0
  let wrongInc = 0

  switch (quality) {
    case 'again':
      nextStep = 0
      wrongInc = 1
      break
    case 'hard':
      nextStep = Math.max(0, record.srsStepIndex)
      wrongInc = 0
      correctInc = 1
      break
    case 'good':
      nextStep = Math.min(validIntervals.length - 1, record.srsStepIndex + 1)
      correctInc = 1
      break
    case 'easy':
      nextStep = Math.min(validIntervals.length - 1, record.srsStepIndex + 2)
      correctInc = 1
      break
  }

  const daysUntilNext = quality === 'again' ? 1 : validIntervals[nextStep] ?? validIntervals[validIntervals.length - 1]
  const updated: GlobalVocabularyRecord = {
    ...record,
    activeRecallCount: record.activeRecallCount + 1,
    quizCorrectCount: record.quizCorrectCount + correctInc,
    quizWrongCount: record.quizWrongCount + wrongInc,
    srsStepIndex: nextStep,
    lastStudiedAt: now.toISOString(),
    nextReviewAt: addDaysIso(now, daysUntilNext),
    inReviewQueue: true
  }

  updated.masteryStatus = computeMasteryStatus(updated)
  return updated
}
