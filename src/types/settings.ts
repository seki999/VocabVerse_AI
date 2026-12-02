import type { AccentCode } from './course'

export type ThemeMode = 'light' | 'dark' | 'system'
export type UiLocale = 'zh' | 'en'
export type SubtitleMode = 'bilingual' | 'en' | 'zh' | 'hidden'
export type LoopMode = 'off' | 'segment' | 'paragraph' | 'scene' | 'course'
export type AudioLanguageMode = 'en-only' | 'en-then-zh' | 'zh-only'

export interface UserSettings {
  theme: ThemeMode
  locale: UiLocale
  fontSizeScale: number // 0.85 to 1.4
  subtitleFontSize: number // px, e.g. 16 to 28
  defaultPlaybackRate: number // 0.5 to 2.0
  defaultVolume: number // 0 to 1
  preferredAccent: AccentCode
  audioLanguageMode: AudioLanguageMode
  autoScrollSubtitles: boolean
  defaultSubtitleMode: SubtitleMode
  srsIntervalsDays: number[] // e.g., [1, 2, 4, 7, 14, 30]
  preferredEnglishVoiceUri: string
  preferredChineseVoiceUri: string
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'system',
  locale: 'zh',
  fontSizeScale: 1,
  subtitleFontSize: 20,
  defaultPlaybackRate: 1.0,
  defaultVolume: 1.0,
  preferredAccent: 'en-US',
  audioLanguageMode: 'en-only',
  autoScrollSubtitles: true,
  defaultSubtitleMode: 'bilingual',
  srsIntervalsDays: [1, 2, 4, 7, 14, 30],
  preferredEnglishVoiceUri: '',
  preferredChineseVoiceUri: ''
}
