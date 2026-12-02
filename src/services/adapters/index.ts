import type { Course, GlobalVocabularyRecord, SceneProgress } from '@/types'

/**
 * Modular extension interfaces prepared for Phase 2+ integrations:
 * - Python FastAPI backend
 * - Cloud database synchronization
 * - LLM API (course generation & open-ended answer grading)
 * - Neural TTS API
 */

export interface CloudSyncAdapter {
  readonly name: string
  isConfigured(): boolean
  pushProgress(payload: {
    vocabulary: GlobalVocabularyRecord[]
    sceneProgress: SceneProgress[]
  }): Promise<void>
  pullProgress(): Promise<{
    vocabulary: GlobalVocabularyRecord[]
    sceneProgress: SceneProgress[]
  } | null>
}

export interface ExternalTtsAdapter {
  readonly name: string
  isConfigured(): boolean
  synthesizeSpeech(text: string, options: { accent: string; gender?: string; rate?: number }): Promise<Blob | null>
}

export interface LlmScoringAdapter {
  readonly name: string
  isConfigured(): boolean
  evaluateFreeSentence(params: {
    prompt: string
    userAnswer: string
    referenceAnswer?: string
    targetWords: string[]
  }): Promise<{
    score: number
    feedbackEn: string
    feedbackZh: string
  } | null>
}

export interface CourseGenerationAdapter {
  readonly name: string
  isConfigured(): boolean
  generateCourse(prompt: string): Promise<Course | null>
}

export class LocalFirstCloudSyncAdapter implements CloudSyncAdapter {
  readonly name = 'local-first-noop'
  isConfigured(): boolean {
    return false
  }
  async pushProgress(): Promise<void> {
    // Local-first mode stores everything in IndexedDB.
  }
  async pullProgress(): Promise<null> {
    return null
  }
}

export class LocalFirstLlmScoringAdapter implements LlmScoringAdapter {
  readonly name = 'local-first-self-eval'
  isConfigured(): boolean {
    return false
  }
  async evaluateFreeSentence(): Promise<null> {
    return null
  }
}

export const serviceAdapters = {
  cloudSync: new LocalFirstCloudSyncAdapter() as CloudSyncAdapter,
  llmScoring: new LocalFirstLlmScoringAdapter() as LlmScoringAdapter
}
