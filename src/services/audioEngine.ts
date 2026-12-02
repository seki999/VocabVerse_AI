import type { AccentCode, AudioLanguageMode, SpeakerGender } from '@/types'

export interface SpeechDiagnostics {
  speechApiSupported: boolean
  voicesLoaded: number
  availableAccents: Record<AccentCode, boolean>
  hasChineseVoice: boolean
  voices: Array<{ name: string; lang: string; voiceURI: string; localService: boolean }>
}

export interface PlaybackRequest {
  audioUrl?: string | null
  textEn: string
  textZh?: string
  accent?: AccentCode
  gender?: SpeakerGender
  voiceHint?: string
  preferredEnglishVoiceUri?: string
  preferredChineseVoiceUri?: string
  rate?: number
  pitch?: number
  volume?: number
  languageMode?: AudioLanguageMode
  onStart?: (source: 'audio-file' | 'web-speech') => void
  onEnd?: () => void
  onError?: (message: string) => void
}

export interface PlaybackStartResult {
  started: boolean
  source: 'audio-file' | 'web-speech' | 'none'
  warning?: string
}

const FEMALE_NAME_HINTS = ['female', 'samantha', 'victoria', 'karen', 'moira', 'tessa', 'serena', 'zira', 'jenny', 'aria', 'sonia', 'libby', 'natasha', 'susan', 'hazel', 'emma', 'ava', 'allison', 'google us english', 'google uk english female']
const MALE_NAME_HINTS = ['male', 'alex', 'daniel', 'oliver', 'david', 'mark', 'guy', 'ryan', 'george', 'james', 'william', 'arthur', 'google uk english male']

class AudioEngine {
  private currentAudio: HTMLAudioElement | null = null
  private playToken = 0
  private paused = false
  private cachedVoices: SpeechSynthesisVoice[] = []

  constructor() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      this.refreshVoices()
      window.speechSynthesis.onvoiceschanged = () => {
        this.refreshVoices()
      }
    }
  }

  refreshVoices(): SpeechSynthesisVoice[] {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.cachedVoices = []
      return []
    }
    this.cachedVoices = window.speechSynthesis.getVoices() || []
    return this.cachedVoices
  }

  getDiagnostics(): SpeechDiagnostics {
    const speechApiSupported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined'

    const voices = speechApiSupported ? this.refreshVoices() : []
    const lowerLangs = voices.map((v) => v.lang.toLowerCase())

    return {
      speechApiSupported,
      voicesLoaded: voices.length,
      availableAccents: {
        'en-US': lowerLangs.some((l) => l.startsWith('en-us') || l === 'en'),
        'en-GB': lowerLangs.some((l) => l.startsWith('en-gb')),
        'en-AU': lowerLangs.some((l) => l.startsWith('en-au'))
      },
      hasChineseVoice: lowerLangs.some((l) => l.startsWith('zh')),
      voices: voices.map((v) => ({
        name: v.name,
        lang: v.lang,
        voiceURI: v.voiceURI,
        localService: v.localService
      }))
    }
  }

  private pickVoice(
    targetLang: string,
    gender?: SpeakerGender,
    voiceHint?: string,
    preferredUri?: string
  ): SpeechSynthesisVoice | null {
    const voices = this.refreshVoices()
    if (!voices.length) return null

    if (preferredUri) {
      const exactPreferred = voices.find((v) => v.voiceURI === preferredUri)
      if (exactPreferred) return exactPreferred
    }

    const langPrefix = targetLang.toLowerCase()
    const baseLang = langPrefix.split('-')[0]

    let candidates = voices.filter((v) => v.lang.toLowerCase().replace('_', '-').startsWith(langPrefix))
    if (!candidates.length) {
      candidates = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang))
    }
    if (!candidates.length) return null

    if (voiceHint) {
      const hintLower = voiceHint.toLowerCase()
      const hinted = candidates.find((v) => v.name.toLowerCase().includes(hintLower))
      if (hinted) return hinted
    }

    if (gender === 'female') {
      const female = candidates.find((v) =>
        FEMALE_NAME_HINTS.some((h) => v.name.toLowerCase().includes(h))
      )
      if (female) return female
    } else if (gender === 'male') {
      const male = candidates.find((v) =>
        MALE_NAME_HINTS.some((h) => v.name.toLowerCase().includes(h))
      )
      if (male) return male
    }

    return candidates[0]
  }

  stop(): void {
    this.playToken++
    this.paused = false

    if (this.currentAudio) {
      try {
        this.currentAudio.pause()
        this.currentAudio.currentTime = 0
        this.currentAudio.onended = null
        this.currentAudio.onerror = null
      } catch {
        // Ignore cleanup errors
      }
      this.currentAudio = null
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel()
      } catch {
        // Ignore cancel errors
      }
    }
  }

  pause(): void {
    this.paused = true
    if (this.currentAudio && !this.currentAudio.paused) {
      this.currentAudio.pause()
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.pause()
      } catch {
        // Ignore
      }
    }
  }

  resume(): void {
    this.paused = false
    if (this.currentAudio && this.currentAudio.paused) {
      void this.currentAudio.play()
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume()
      } catch {
        // Ignore
      }
    }
  }

  isPaused(): boolean {
    return this.paused
  }

  getActiveToken(): number {
    return this.playToken
  }

  /**
   * Plays a segment or line. Guarantees no overlapping audio/speech tasks.
   * Priority 1: Bundled HTML5 Audio file.
   * Priority 2: Web Speech API.
   * Explicitly reports failure if browser lacks speech support — never fakes playback.
   */
  async play(req: PlaybackRequest): Promise<PlaybackStartResult> {
    this.stop()
    const myToken = this.playToken

    const rate = Math.min(2.0, Math.max(0.5, req.rate ?? 1.0))
    const volume = Math.min(1.0, Math.max(0.0, req.volume ?? 1.0))
    const languageMode = req.languageMode ?? 'en-only'

    // Priority 1: Pre-generated audio file
    if (req.audioUrl) {
      const audioOk = await this.tryPlayAudioFile(req.audioUrl, rate, volume, myToken, () => {
        if (this.playToken !== myToken) return
        if (languageMode === 'en-then-zh' && req.textZh) {
          this.speakSingleUtterance(
            req.textZh,
            'zh-CN',
            undefined,
            undefined,
            req.preferredChineseVoiceUri,
            rate,
            1.0,
            volume,
            myToken,
            () => {
              if (this.playToken === myToken) req.onEnd?.()
            },
            (errMsg) => {
              if (this.playToken === myToken) req.onError?.(errMsg)
            }
          )
        } else {
          req.onEnd?.()
        }
      })

      if (audioOk) {
        req.onStart?.('audio-file')
        return { started: true, source: 'audio-file' }
      }
      // If pre-generated audio failed to load, fall through to Web Speech API
    }

    // Priority 2: Web Speech API
    if (
      typeof window === 'undefined' ||
      !('speechSynthesis' in window) ||
      typeof SpeechSynthesisUtterance === 'undefined'
    ) {
      const msg =
        '当前浏览器不支持 Web Speech API 实时朗读，且该句子未附带音频文件。请更换现代浏览器或导入含音频的课程包。'
      req.onError?.(msg)
      return { started: false, source: 'none', warning: msg }
    }

    const accent = req.accent ?? 'en-US'
    const diagnostics = this.getDiagnostics()
    let warning: string | undefined
    if (diagnostics.voicesLoaded > 0 && !diagnostics.availableAccents[accent]) {
      warning = `浏览器未安装 ${accent} 语音引擎，将回退到默认英语语音。`
    }

    req.onStart?.('web-speech')

    this.speakSingleUtterance(
      req.textEn,
      accent,
      req.gender,
      req.voiceHint,
      req.preferredEnglishVoiceUri,
      rate,
      req.pitch ?? 1.0,
      volume,
      myToken,
      () => {
        if (this.playToken !== myToken) return
        if (languageMode === 'en-then-zh' && req.textZh) {
          this.speakSingleUtterance(
            req.textZh,
            'zh-CN',
            undefined,
            undefined,
            req.preferredChineseVoiceUri,
            rate,
            1.0,
            volume,
            myToken,
            () => {
              if (this.playToken === myToken) req.onEnd?.()
            },
            (errMsg) => {
              if (this.playToken === myToken) req.onError?.(errMsg)
            }
          )
        } else {
          req.onEnd?.()
        }
      },
      (errMsg) => {
        if (this.playToken === myToken) req.onError?.(errMsg)
      }
    )

    return { started: true, source: 'web-speech', warning }
  }

  private tryPlayAudioFile(
    url: string,
    rate: number,
    volume: number,
    token: number,
    onEnded: () => void
  ): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        const audio = new Audio(url)
        audio.playbackRate = rate
        audio.volume = volume
        this.currentAudio = audio

        let settled = false
        audio.onended = () => {
          if (this.playToken === token) {
            onEnded()
          }
        }
        audio.onerror = () => {
          if (!settled) {
            settled = true
            if (this.currentAudio === audio) this.currentAudio = null
            resolve(false)
          }
        }

        const playPromise = audio.play()
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (!settled) {
                settled = true
                resolve(true)
              }
            })
            .catch(() => {
              if (!settled) {
                settled = true
                if (this.currentAudio === audio) this.currentAudio = null
                resolve(false)
              }
            })
        } else {
          settled = true
          resolve(true)
        }
      } catch {
        resolve(false)
      }
    })
  }

  private speakSingleUtterance(
    text: string,
    lang: string,
    gender: SpeakerGender | undefined,
    voiceHint: string | undefined,
    preferredUri: string | undefined,
    rate: number,
    pitch: number,
    volume: number,
    token: number,
    onDone: () => void,
    onError: (msg: string) => void
  ): void {
    if (this.playToken !== token) return
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = lang
    utterance.rate = rate
    utterance.pitch = pitch
    utterance.volume = volume

    const voice = this.pickVoice(lang, gender, voiceHint, preferredUri)
    if (voice) {
      utterance.voice = voice
    }

    utterance.onend = () => {
      if (this.playToken === token) {
        onDone()
      }
    }

    utterance.onerror = (event) => {
      if (this.playToken !== token) return
      // 'interrupted' and 'canceled' are normal when stopping/skipping
      if (event.error === 'interrupted' || event.error === 'canceled') return
      onError(`语音播放失败 (${event.error || 'unknown error'})，请检查系统语音设置。`)
    }

    window.speechSynthesis.speak(utterance)
  }

  /**
   * Quick pronunciation helper for a single word or sentence.
   */
  speakQuick(
    text: string,
    accent: AccentCode = 'en-US',
    rate = 1.0,
    volume = 1.0,
    preferredVoiceUri?: string
  ): Promise<PlaybackStartResult> {
    return this.play({
      textEn: text,
      accent,
      rate,
      volume,
      preferredEnglishVoiceUri: preferredVoiceUri,
      languageMode: 'en-only'
    })
  }
}

export const audioEngine = new AudioEngine()
