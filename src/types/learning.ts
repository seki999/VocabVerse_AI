export type MasteryStatus =
  | 'unlearned'
  | 'learning'
  | 'unfamiliar'
  | 'familiar'
  | 'mastered'

export type RecallMode =
  | 'image-to-word'
  | 'zh-to-en'
  | 'en-to-zh'
  | 'audio-to-word'
  | 'spelling'
  | 'cloze'
  | 'context-choice'

export type RecallQuality = 'again' | 'hard' | 'good' | 'easy'

export interface VocabularyOccurrenceRef {
  courseId: string
  courseTitle: string
  sceneId: string
  sceneTitle: string
  segmentId?: string
  exampleEn?: string
  exampleZh?: string
}

export interface GlobalVocabularyRecord {
  lemmaKey: string // normalized lowercase lemma
  lemma: string
  phonetic: string
  partOfSpeech: string
  meanings: Array<{ partOfSpeech?: string; zh: string; en?: string }>
  definitionEn: string
  forms: string[]
  collocations: Array<{ en: string; zh?: string }>
  imageSrc?: string | null
  imageCourseId?: string | null
  courseIds: string[]
  sceneKeys: string[] // `${courseId}::${sceneId}`
  exposureCount: number
  activeRecallCount: number
  quizCorrectCount: number
  quizWrongCount: number
  lastStudiedAt: string | null
  nextReviewAt: string | null
  srsStepIndex: number
  masteryStatus: MasteryStatus
  inReviewQueue: boolean
  userNotes?: string
}

export interface PlaybackPosition {
  courseId: string
  sceneId: string
  segmentId: string
  segmentIndex: number
  mode: 'player' | 'reader' | 'toeic' | 'quiz'
  updatedAt: string
}

export interface SceneProgress {
  key: string // `${courseId}::${sceneId}`
  courseId: string
  sceneId: string
  completedSegmentIds: string[]
  totalSegments: number
  completed: boolean
  lastSegmentIndex: number
  readingProgressPercent: number
  bestQuizAccuracy: number | null
  bestToeicAccuracy: number | null
  attemptsCount: number
  studySeconds: number
  lastStudiedAt: string
}

export interface QuizQuestionAnswerRecord {
  quizId: string
  userAnswer: string | string[] | boolean | null
  isCorrect: boolean | null // null for self-evaluated open-ended unless rated
  selfRating?: 'needs-work' | 'partial' | 'good'
  targetWordIds: string[]
}

export interface QuizAttemptRecord {
  id: string
  courseId: string
  sceneId: string
  isToeic: boolean
  examMode: 'study' | 'exam' | 'standard'
  startedAt: string
  completedAt: string
  durationSeconds: number
  totalGradable: number
  correctCount: number
  accuracy: number // 0 to 1
  answers: QuizQuestionAnswerRecord[]
}

export interface SavedSentence {
  id: string // `${courseId}::${sceneId}::${segmentId}`
  courseId: string
  courseTitle: string
  sceneId: string
  sceneTitle: string
  segmentId: string
  textEn: string
  textZh: string
  savedAt: string
}

export interface DailyStudyLog {
  date: string // YYYY-MM-DD
  studySeconds: number
  segmentsCompleted: number
  reviewsCompleted: number
  quizzesCompleted: number
}

export interface CoverageOccurrence {
  sceneId: string
  sourceType: 'segment' | 'passage' | 'quiz-content' | 'explanation-only'
  sourceId: string
  segmentId?: string
  matchedForm: string
  textEn: string
  textZh?: string
}

export interface WordSceneCoverageCell {
  wordId: string
  lemma: string
  sceneId: string
  contentCount: number // occurrences in actual learning content (segments, passages, quiz prompts/options)
  explanationOnlyCount: number // occurrences ONLY in explanations/glossary
  covered: boolean // true ONLY if contentCount > 0
  occurrences: CoverageOccurrence[]
}

export interface SceneCoverageSummary {
  sceneId: string
  coveredWordIds: string[]
  missingWordIds: string[]
  coverageRate: number // 0..1
}

export interface CourseCoverageReport {
  courseId: string
  totalWords: number
  totalScenes: number
  idealSlots: number // totalWords * totalScenes
  coveredSlots: number
  overallCoverageRate: number
  declaredCoverageRate?: number
  coverageMismatchWarning: boolean
  matrix: Record<string, Record<string, WordSceneCoverageCell>> // wordId -> sceneId -> cell
  byScene: Record<string, SceneCoverageSummary>
  byWord: Record<string, {
    wordId: string
    lemma: string
    coveredSceneCount: number
    missingSceneIds: string[]
    totalContentOccurrences: number
  }>
  uncoveredWordIds: string[] // words with 0 content occurrences across the whole course
}
