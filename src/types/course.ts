export type AccentCode = 'en-US' | 'en-GB' | 'en-AU'
export type SpeakerGender = 'male' | 'female' | 'neutral'
export type CefrLevel = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2'

export interface Difficulty {
  label: string
  labelZh?: string
  cefr?: CefrLevel
  toeicRange?: string
  level: number
}

export interface ImageAssetObject {
  src: string
  alt?: string
  altZh?: string
  caption?: string
  captionZh?: string
  isPlaceholder?: boolean
  placeholderLabel?: string
}

export type ImageAsset = string | ImageAssetObject

export interface AudioAssetObject {
  src: string
  durationSeconds?: number
  startSeconds?: number
  endSeconds?: number
  mimeType?: string
}

export type AudioAsset = string | AudioAssetObject

export interface WordMeaning {
  partOfSpeech?: string
  zh: string
  en?: string
  contextHint?: string
}

export interface Collocation {
  en: string
  zh?: string
}

export interface WordExample {
  en: string
  zh?: string
}

export interface TargetWord {
  id: string
  lemma: string
  phonetic: string
  partOfSpeech: string
  meanings: WordMeaning[]
  definitionEn: string
  forms: string[]
  collocations: Collocation[]
  image?: ImageAsset | null
  audio?: AudioAsset | null
  examples?: WordExample[]
  tags?: string[]
}

export interface Speaker {
  id: string
  name: string
  nameZh?: string
  role?: string
  accent?: AccentCode
  gender?: SpeakerGender
  voiceHint?: string
  rate?: number
  pitch?: number
  avatar?: ImageAsset | null
}

export interface WordAnnotation {
  wordId: string
  surfaceForm: string
  meaningZh?: string
  noteEn?: string
  noteZh?: string
}

export interface Segment {
  id: string
  paragraphIndex?: number
  speakerId?: string | null
  textEn: string
  textZh: string
  image?: ImageAsset | null
  audio?: AudioAsset | null
  durationSeconds: number
  targetWordIds: string[]
  optionalWordAnnotations?: WordAnnotation[]
  passageId?: string | null
}

export type PassageFormat =
  | 'article'
  | 'email'
  | 'advertisement'
  | 'table'
  | 'notice'
  | 'chat'
  | 'memo'
  | 'form'
  | 'listening-script'
  | 'other'

export interface PassageTableData {
  headers: string[]
  rows: string[][]
}

export interface PassageChatMessage {
  sender: string
  time?: string
  textEn: string
  textZh?: string
}

export interface Passage {
  id: string
  title?: string
  titleZh?: string
  format: PassageFormat
  groupId?: string | null
  headerMeta?: Record<string, string>
  textEn: string
  textZh?: string
  tableData?: PassageTableData
  chatMessages?: PassageChatMessage[]
  image?: ImageAsset | null
  audio?: AudioAsset | null
  segmentIds?: string[]
  targetWordIds?: string[]
}

export type QuizType =
  | 'single-choice'
  | 'multiple-choice'
  | 'true-false'
  | 'fill-in-blank'
  | 'word-meaning-match'
  | 'image-to-word'
  | 'audio-to-word'
  | 'reading-comprehension'
  | 'listening-comprehension'
  | 'en-to-zh'
  | 'zh-to-en'
  | 'free-sentence'

export type ToeicPartNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7

export interface QuizOption {
  id: string
  textEn: string
  textZh?: string
  image?: ImageAsset | null
}

export interface Quiz {
  id: string
  type: QuizType
  toeicPart?: ToeicPartNumber | null
  passageId?: string | null
  passageIds?: string[]
  audio?: AudioAsset | null
  audioTextEn?: string
  audioTextZh?: string
  image?: ImageAsset | null
  question: string
  questionZh?: string
  options?: QuizOption[]
  correctAnswer?: string | boolean | string[] | null
  acceptableAnswers?: string[]
  referenceAnswer?: string
  referenceAnswerZh?: string
  evaluationChecklist?: string[]
  explanationEn: string
  explanationZh: string
  maxAudioPlaysInExam?: number
  targetWordIds: string[]
  relatedSegmentIds: string[]
}

export interface ToeicConfig {
  timeLimitMinutes?: number
  listeningPlayLimit?: number
  partsIncluded?: ToeicPartNumber[]
  instructionsEn?: string
  instructionsZh?: string
}

export interface Scene {
  id: string
  order?: number
  type: string
  typeLabel?: string
  typeLabelZh?: string
  isToeicExam?: boolean
  title: string
  titleZh: string
  description: string
  descriptionZh?: string
  difficulty?: Difficulty
  coverImage?: ImageAsset | null
  estimatedDurationSeconds: number
  speakers: Speaker[]
  segments: Segment[]
  passages: Passage[]
  quizzes: Quiz[]
  toeicConfig?: ToeicConfig
  targetWordIds: string[]
}

export interface CourseMetadata {
  author?: string
  generator?: string
  languagePair?: string
  tags?: string[]
  courseRevision?: number
  revisionNotes?: string
  declaredCoverageRate?: number
  license?: string
  [key: string]: unknown
}

export interface Course {
  schemaVersion: string
  courseId: string
  title: string
  titleZh: string
  description: string
  descriptionZh?: string
  createdAt: string
  updatedAt: string
  difficulty: Difficulty
  estimatedDurationSeconds: number
  coverImage?: ImageAsset | null
  targetWords: TargetWord[]
  scenes: Scene[]
  metadata: CourseMetadata
}

export type CourseSourceType = 'preset' | 'imported-json' | 'imported-zip'

export interface StoredCourseRecord {
  courseId: string
  course: Course
  source: CourseSourceType
  basePath?: string // e.g., './courses/demo-course/' for preset courses
  importedAt: string
  favorite: boolean
  offlineCached?: boolean
}

export interface CourseIndexEntry {
  courseId: string
  path: string // relative to public/courses/, e.g., 'demo-course/course.json'
  baseDir: string // e.g., 'demo-course'
  title: string
  titleZh: string
  wordCount: number
  sceneCount: number
  difficulty: Difficulty
  updatedAt: string
}

export interface CourseIndexFile {
  generatedAt: string
  schemaVersion: string
  courses: CourseIndexEntry[]
}
