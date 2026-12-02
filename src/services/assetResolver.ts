import type { AudioAsset, ImageAsset, StoredCourseRecord } from '@/types'
import { getDb, makeAssetKey } from './db'
import {
  isExternalHttpUrl,
  normalizeAudioAsset,
  normalizeImageAsset,
  sanitizeAudioSrc,
  sanitizeImageSrc
} from '@/utils/security'

const objectUrlCache = new Map<string, string>()

function resolveStaticRelativePath(relativePath: string, basePath?: string): string {
  const cleanRel = relativePath.replace(/^\.\//, '').replace(/^\/+/, '')
  if (!basePath) return `./${cleanRel}`
  const cleanBase = basePath.endsWith('/') ? basePath : `${basePath}/`
  return `${cleanBase}${cleanRel}`
}

export async function resolveImageUrl(
  asset: ImageAsset | null | undefined,
  courseRecord?: Pick<StoredCourseRecord, 'courseId' | 'source' | 'basePath'> | null
): Promise<string | null> {
  const norm = normalizeImageAsset(asset)
  if (!norm) return null
  const safeSrc = sanitizeImageSrc(norm.src)
  if (!safeSrc) return null

  if (safeSrc.startsWith('data:') || safeSrc.startsWith('blob:') || isExternalHttpUrl(safeSrc)) {
    return safeSrc
  }

  if (!courseRecord) return safeSrc

  // Check IndexedDB stored assets first (for ZIP imports or cached overrides)
  const cacheKey = makeAssetKey(courseRecord.courseId, safeSrc)
  if (objectUrlCache.has(cacheKey)) {
    return objectUrlCache.get(cacheKey)!
  }

  try {
    const db = await getDb()
    const stored = await db.get('assets', cacheKey)
    if (stored?.blob) {
      const url = URL.createObjectURL(stored.blob)
      objectUrlCache.set(cacheKey, url)
      return url
    }
  } catch {
    // Fallback to static resolution if IndexedDB unavailable
  }

  if (courseRecord.basePath) {
    return resolveStaticRelativePath(safeSrc, courseRecord.basePath)
  }

  return null
}

export async function resolveAudioUrl(
  asset: AudioAsset | null | undefined,
  courseRecord?: Pick<StoredCourseRecord, 'courseId' | 'source' | 'basePath'> | null
): Promise<string | null> {
  const norm = normalizeAudioAsset(asset)
  if (!norm) return null
  const safeSrc = sanitizeAudioSrc(norm.src)
  if (!safeSrc) return null

  if (safeSrc.startsWith('data:') || safeSrc.startsWith('blob:') || isExternalHttpUrl(safeSrc)) {
    return safeSrc
  }

  if (!courseRecord) return safeSrc

  const cacheKey = makeAssetKey(courseRecord.courseId, safeSrc)
  if (objectUrlCache.has(cacheKey)) {
    return objectUrlCache.get(cacheKey)!
  }

  try {
    const db = await getDb()
    const stored = await db.get('assets', cacheKey)
    if (stored?.blob) {
      const url = URL.createObjectURL(stored.blob)
      objectUrlCache.set(cacheKey, url)
      return url
    }
  } catch {
    // Fallback to static path
  }

  if (courseRecord.basePath) {
    return resolveStaticRelativePath(safeSrc, courseRecord.basePath)
  }

  return null
}

export function revokeCourseObjectUrls(courseId: string): void {
  const prefix = `${courseId}::`
  for (const [key, url] of objectUrlCache.entries()) {
    if (key.startsWith(prefix)) {
      URL.revokeObjectURL(url)
      objectUrlCache.delete(key)
    }
  }
}
