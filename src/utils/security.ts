import type { AudioAsset, AudioAssetObject, ImageAsset, ImageAssetObject } from '@/types'

export const MAX_JSON_FILE_SIZE_BYTES = 20 * 1024 * 1024 // 20 MB
export const MAX_ZIP_FILE_SIZE_BYTES = 200 * 1024 * 1024 // 200 MB
export const MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES = 350 * 1024 * 1024 // 350 MB
export const MAX_ZIP_ENTRY_COUNT = 1000
export const MAX_SINGLE_ASSET_SIZE_BYTES = 50 * 1024 * 1024 // 50 MB

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.svg',
  '.avif'
])

export const ALLOWED_AUDIO_EXTENSIONS = new Set([
  '.mp3',
  '.wav',
  '.ogg',
  '.m4a',
  '.aac',
  '.webm'
])

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i
const SAFE_DATA_AUDIO_RE = /^data:audio\/(mpeg|mp3|wav|ogg|webm|mp4|aac);base64,[A-Za-z0-9+/=\s]+$/i

export function hasDangerousScheme(url: string): boolean {
  const trimmed = url.trim().toLowerCase()
  return (
    trimmed.startsWith('javascript:') ||
    trimmed.startsWith('vbscript:') ||
    trimmed.startsWith('file:') ||
    trimmed.startsWith('data:text/') ||
    trimmed.startsWith('data:application/')
  )
}

export function isExternalHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

export function isSafeRelativeAssetPath(path: string): boolean {
  const cleaned = path.trim()
  if (!cleaned || cleaned.length > 500) return false
  if (cleaned.startsWith('/') || cleaned.startsWith('\\') || cleaned.includes('\0')) return false
  if (/^[a-zA-Z]:/.test(cleaned)) return false
  const normalized = cleaned.replace(/\\/g, '/')
  const segments = normalized.split('/')
  for (const seg of segments) {
    if (seg === '..' || seg === '.') return false
  }
  return true
}

export function sanitizeImageSrc(src: string | null | undefined): string | null {
  if (!src || typeof src !== 'string') return null
  const trimmed = src.trim()
  if (!trimmed || hasDangerousScheme(trimmed)) return null

  if (trimmed.startsWith('blob:')) return trimmed
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed
  if (trimmed.startsWith('data:')) return null

  if (isExternalHttpUrl(trimmed)) {
    // Allow https (and http for localhost dev only)
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return trimmed
    }
    return null
  }

  if (isSafeRelativeAssetPath(trimmed)) {
    return trimmed.replace(/\\/g, '/')
  }
  return null
}

export function sanitizeAudioSrc(src: string | null | undefined): string | null {
  if (!src || typeof src !== 'string') return null
  const trimmed = src.trim()
  if (!trimmed || hasDangerousScheme(trimmed)) return null

  if (trimmed.startsWith('blob:')) return trimmed
  if (SAFE_DATA_AUDIO_RE.test(trimmed)) return trimmed
  if (trimmed.startsWith('data:')) return null

  if (isExternalHttpUrl(trimmed)) {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
      return trimmed
    }
    return null
  }

  if (isSafeRelativeAssetPath(trimmed)) {
    return trimmed.replace(/\\/g, '/')
  }
  return null
}

/**
 * Sanitizes a ZIP entry path to prevent Zip-Slip directory traversal attacks.
 * Returns normalized relative path or null if unsafe.
 */
export function sanitizeZipEntryPath(entryName: string): string | null {
  if (!entryName || entryName.includes('\0')) return null
  const normalized = entryName.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!normalized) return null
  if (/^[a-zA-Z]:/.test(normalized)) return null

  const parts = normalized.split('/').filter((p) => p.length > 0)
  if (parts.length === 0) return null

  for (const part of parts) {
    if (part === '..' || part === '.') return null
  }
  return parts.join('/')
}

export function getFileExtension(path: string): string {
  const idx = path.lastIndexOf('.')
  if (idx === -1) return ''
  return path.slice(idx).toLowerCase()
}

export function normalizeImageAsset(asset: ImageAsset | null | undefined): ImageAssetObject | null {
  if (!asset) return null
  if (typeof asset === 'string') {
    return { src: asset }
  }
  if (typeof asset === 'object' && typeof asset.src === 'string') {
    return asset
  }
  return null
}

export function normalizeAudioAsset(asset: AudioAsset | null | undefined): AudioAssetObject | null {
  if (!asset) return null
  if (typeof asset === 'string') {
    return { src: asset }
  }
  if (typeof asset === 'object' && typeof asset.src === 'string') {
    return asset
  }
  return null
}

export function isSupportedSchemaVersion(version: string): {
  supported: boolean
  major: number
  minor: number
  patch: number
  reason?: string
} {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim())
  if (!match) {
    return { supported: false, major: 0, minor: 0, patch: 0, reason: 'Invalid semantic version format.' }
  }
  const major = Number(match[1])
  const minor = Number(match[2])
  const patch = Number(match[3])
  if (major !== 1) {
    return {
      supported: false,
      major,
      minor,
      patch,
      reason: `Unsupported schema major version ${major}. This version of VocabVerse AI supports schema v1.x.x.`
    }
  }
  return { supported: true, major, minor, patch }
}
