import { afterEach, describe, expect, it, vi } from 'vitest'
import { audioEngine } from '@/services/audioEngine'

describe('AudioEngine Concurrency & Honest Browser Fallback', () => {
  const originalSpeech = window.speechSynthesis
  const originalUtterance = (globalThis as Record<string, unknown>).SpeechSynthesisUtterance

  afterEach(() => {
    audioEngine.stop()
    Object.defineProperty(window, 'speechSynthesis', {
      value: originalSpeech,
      configurable: true,
      writable: true
    })
    ;(globalThis as Record<string, unknown>).SpeechSynthesisUtterance = originalUtterance
  })

  it('reports explicit error and does not pretend playback succeeded when Web Speech API is unavailable', async () => {
    Object.defineProperty(window, 'speechSynthesis', {
      value: undefined,
      configurable: true,
      writable: true
    })
    ;(globalThis as Record<string, unknown>).SpeechSynthesisUtterance = undefined

    const onError = vi.fn()
    const res = await audioEngine.play({
      textEn: 'Hello world',
      onError
    })

    expect(res.started).toBe(false)
    expect(res.source).toBe('none')
    expect(res.warning).toBeTruthy()
    expect(onError).toHaveBeenCalledTimes(1)
  })

  it('prevents overlapping speech tasks by canceling previous speech and advancing playToken', async () => {
    const cancel = vi.fn()
    const speak = vi.fn()
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        cancel,
        speak,
        pause: vi.fn(),
        resume: vi.fn(),
        getVoices: () => []
      },
      configurable: true,
      writable: true
    })
    class MockUtterance {
      text: string
      lang = ''
      rate = 1
      pitch = 1
      volume = 1
      voice: SpeechSynthesisVoice | null = null
      onend: (() => void) | null = null
      onerror: ((e: { error: string }) => void) | null = null
      constructor(t: string) {
        this.text = t
      }
    }
    ;(globalThis as Record<string, unknown>).SpeechSynthesisUtterance = MockUtterance

    const tokenBefore = audioEngine.getActiveToken()
    const r1 = await audioEngine.play({ textEn: 'First line' })
    const token1 = audioEngine.getActiveToken()
    const r2 = await audioEngine.play({ textEn: 'Second line' })
    const token2 = audioEngine.getActiveToken()

    expect(r1.started).toBe(true)
    expect(r2.started).toBe(true)
    expect(token1).toBeGreaterThan(tokenBefore)
    expect(token2).toBeGreaterThan(token1)
    expect(cancel).toHaveBeenCalledTimes(2)
    expect(speak).toHaveBeenCalledTimes(2)
  })
})
