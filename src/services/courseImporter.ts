import JSZip from 'jszip'
import type { Course, StoredCourseRecord } from '@/types'
import { getDb, makeAssetKey, toPlain } from './db'
import { revokeCourseObjectUrls } from './assetResolver'
import { validateCourseData, type CourseValidationIssue } from './schemaValidator'
import {
  ALLOWED_AUDIO_EXTENSIONS,
  ALLOWED_IMAGE_EXTENSIONS,
  getFileExtension,
  MAX_JSON_FILE_SIZE_BYTES,
  MAX_SINGLE_ASSET_SIZE_BYTES,
  MAX_ZIP_ENTRY_COUNT,
  MAX_ZIP_FILE_SIZE_BYTES,
  MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES,
  normalizeAudioAsset,
  normalizeImageAsset,
  sanitizeAudioSrc,
  sanitizeImageSrc,
  sanitizeZipEntryPath
} from '@/utils/security'

export interface CourseImportOutcome {
  success: boolean
  fileName: string
  courseId?: string
  title?: string
  updated?: boolean
  assetCount?: number
  issues: CourseValidationIssue[]
  error?: string
}

function guessMimeType(ext: string): string {
  switch (ext) {
    case '.png':
      return 'image/png'
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.webp':
      return 'image/webp'
    case '.gif':
      return 'image/gif'
    case '.svg':
      return 'image/svg+xml'
    case '.avif':
      return 'image/avif'
    case '.mp3':
      return 'audio/mpeg'
    case '.wav':
      return 'audio/wav'
    case '.ogg':
      return 'audio/ogg'
    case '.m4a':
      return 'audio/mp4'
    case '.aac':
      return 'audio/aac'
    case '.webm':
      return 'audio/webm'
    default:
      return 'application/octet-stream'
  }
}

export async function saveCourseToDb(
  course: Course,
  source: StoredCourseRecord['source'],
  options?: { basePath?: string; assets?: Array<{ path: string; blob: Blob; mimeType: string }> }
): Promise<{ updated: boolean }> {
  const db = await getDb()
  const existing = await db.get('courses', course.courseId)

  const record: StoredCourseRecord = toPlain({
    courseId: course.courseId,
    course,
    source,
    basePath: options?.basePath ?? existing?.basePath,
    importedAt: new Date().toISOString(),
    favorite: existing?.favorite ?? false,
    offlineCached: source === 'imported-zip' ? true : existing?.offlineCached
  })

  await db.put('courses', record)

  if (options?.assets && options.assets.length > 0) {
    revokeCourseObjectUrls(course.courseId)
    const tx = db.transaction('assets', 'readwrite')
    for (const asset of options.assets) {
      const key = makeAssetKey(course.courseId, asset.path)
      await tx.store.put({
        key,
        courseId: course.courseId,
        path: asset.path,
        mimeType: asset.mimeType,
        blob: asset.blob,
        updatedAt: new Date().toISOString()
      })
    }
    await tx.done
  }

  return { updated: Boolean(existing) }
}

export async function importCourseJsonText(
  jsonText: string,
  fileName = 'course.json'
): Promise<CourseImportOutcome> {
  if (jsonText.length > MAX_JSON_FILE_SIZE_BYTES) {
    return {
      success: false,
      fileName,
      issues: [],
      error: `JSON file exceeds maximum allowed size (${Math.round(MAX_JSON_FILE_SIZE_BYTES / 1024 / 1024)} MB).`
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (e) {
    return {
      success: false,
      fileName,
      issues: [],
      error: `Invalid JSON syntax: ${e instanceof Error ? e.message : String(e)}`
    }
  }

  const validation = validateCourseData(parsed)
  if (!validation.valid || !validation.course) {
    return {
      success: false,
      fileName,
      issues: validation.issues,
      error: `Course schema validation failed with ${validation.issues.filter((i) => i.severity === 'error').length} error(s).`
    }
  }

  const { updated } = await saveCourseToDb(validation.course, 'imported-json')
  return {
    success: true,
    fileName,
    courseId: validation.course.courseId,
    title: validation.course.title,
    updated,
    assetCount: 0,
    issues: validation.issues
  }
}

export async function importCourseZipFile(file: File | Blob, fileName = 'course.zip'): Promise<CourseImportOutcome> {
  if (file.size > MAX_ZIP_FILE_SIZE_BYTES) {
    return {
      success: false,
      fileName,
      issues: [],
      error: `ZIP package exceeds maximum allowed size (${Math.round(MAX_ZIP_FILE_SIZE_BYTES / 1024 / 1024)} MB).`
    }
  }

  let zip: JSZip
  try {
    zip = await JSZip.loadAsync(file)
  } catch (e) {
    return {
      success: false,
      fileName,
      issues: [],
      error: `Unable to read ZIP archive: ${e instanceof Error ? e.message : String(e)}`
    }
  }

  const allEntries = Object.values(zip.files).filter((entry) => !entry.dir)
  if (allEntries.length > MAX_ZIP_ENTRY_COUNT) {
    return {
      success: false,
      fileName,
      issues: [],
      error: `ZIP contains too many files (${allEntries.length} > ${MAX_ZIP_ENTRY_COUNT}).`
    }
  }

  // Sanitize all paths and reject Zip-Slip traversal (check both raw unsafeOriginalName and normalized name)
  const safeEntries: Array<{ entry: JSZip.JSZipObject; safePath: string }> = []
  for (const entry of allEntries) {
    const rawName = (entry as unknown as { unsafeOriginalName?: string }).unsafeOriginalName || entry.name
    // Ignore macOS metadata entries
    if (rawName.startsWith('__MACOSX/') || rawName.endsWith('/.DS_Store') || rawName === '.DS_Store') {
      continue
    }
    const safePath = sanitizeZipEntryPath(rawName)
    if (!safePath) {
      return {
        success: false,
        fileName,
        issues: [],
        error: `Security check rejected unsafe ZIP entry path: "${rawName}".`
      }
    }
    safeEntries.push({ entry, safePath })
  }

  // Locate course.json (either root course.json or inside a single top-level folder)
  const courseJsonMatch = safeEntries.find(
    (item) => item.safePath === 'course.json' || item.safePath.endsWith('/course.json')
  )
  if (!courseJsonMatch) {
    return {
      success: false,
      fileName,
      issues: [],
      error: 'ZIP package must contain a course.json file.'
    }
  }

  const rootPrefix = courseJsonMatch.safePath.endsWith('/course.json')
    ? courseJsonMatch.safePath.slice(0, -'course.json'.length)
    : ''

  const jsonBytes = await courseJsonMatch.entry.async('uint8array')
  if (jsonBytes.byteLength > MAX_JSON_FILE_SIZE_BYTES) {
    return {
      success: false,
      fileName,
      issues: [],
      error: 'course.json inside ZIP exceeds maximum allowed size.'
    }
  }

  const jsonText = new TextDecoder('utf-8').decode(jsonBytes)
  let parsed: unknown
  try {
    parsed = JSON.parse(jsonText)
  } catch (e) {
    return {
      success: false,
      fileName,
      issues: [],
      error: `Invalid JSON in course.json: ${e instanceof Error ? e.message : String(e)}`
    }
  }

  const validation = validateCourseData(parsed)
  if (!validation.valid || !validation.course) {
    return {
      success: false,
      fileName,
      issues: validation.issues,
      error: `Course schema validation failed with ${validation.issues.filter((i) => i.severity === 'error').length} error(s).`
    }
  }

  // Extract allowed media assets safely with total uncompressed byte guard
  let totalUncompressed = jsonBytes.byteLength
  const assets: Array<{ path: string; blob: Blob; mimeType: string }> = []

  for (const item of safeEntries) {
    if (item === courseJsonMatch) continue
    const relPath = rootPrefix && item.safePath.startsWith(rootPrefix)
      ? item.safePath.slice(rootPrefix.length)
      : item.safePath
    if (!relPath) continue

    const ext = getFileExtension(relPath)
    if (!ALLOWED_IMAGE_EXTENSIONS.has(ext) && !ALLOWED_AUDIO_EXTENSIONS.has(ext)) {
      // Skip non-media helper files safely instead of storing arbitrary executables/scripts
      continue
    }

    const bytes = await item.entry.async('uint8array')
    if (bytes.byteLength > MAX_SINGLE_ASSET_SIZE_BYTES) {
      return {
        success: false,
        fileName,
        issues: validation.issues,
        error: `Asset "${relPath}" exceeds single asset size limit.`
      }
    }
    totalUncompressed += bytes.byteLength
    if (totalUncompressed > MAX_ZIP_TOTAL_UNCOMPRESSED_BYTES) {
      return {
        success: false,
        fileName,
        issues: validation.issues,
        error: 'Total uncompressed ZIP contents exceed safe memory limit.'
      }
    }

    const mimeType = guessMimeType(ext)
    assets.push({
      path: relPath,
      blob: new Blob([bytes], { type: mimeType }),
      mimeType
    })
  }

  const { updated } = await saveCourseToDb(validation.course, 'imported-zip', { assets })
  return {
    success: true,
    fileName,
    courseId: validation.course.courseId,
    title: validation.course.title,
    updated,
    assetCount: assets.length,
    issues: validation.issues
  }
}

export async function importCourseFiles(files: FileList | File[]): Promise<CourseImportOutcome[]> {
  const outcomes: CourseImportOutcome[] = []
  const list = Array.from(files)

  for (const file of list) {
    const ext = getFileExtension(file.name)
    if (ext === '.zip') {
      outcomes.push(await importCourseZipFile(file, file.name))
    } else if (ext === '.json') {
      if (file.size > MAX_JSON_FILE_SIZE_BYTES) {
        outcomes.push({
          success: false,
          fileName: file.name,
          issues: [],
          error: 'JSON file exceeds maximum size limit.'
        })
        continue
      }
      const text = await file.text()
      outcomes.push(await importCourseJsonText(text, file.name))
    } else {
      outcomes.push({
        success: false,
        fileName: file.name,
        issues: [],
        error: 'Unsupported file format. Please select .json or .zip course files.'
      })
    }
  }

  return outcomes
}

function collectCourseRelativeAssets(course: Course): string[] {
  const paths = new Set<string>()
  const pushImg = (asset: unknown) => {
    const norm = normalizeImageAsset(asset as never)
    if (!norm) return
    const safe = sanitizeImageSrc(norm.src)
    if (safe && !safe.startsWith('http') && !safe.startsWith('data:') && !safe.startsWith('blob:')) {
      paths.add(safe)
    }
  }
  const pushAud = (asset: unknown) => {
    const norm = normalizeAudioAsset(asset as never)
    if (!norm) return
    const safe = sanitizeAudioSrc(norm.src)
    if (safe && !safe.startsWith('http') && !safe.startsWith('data:') && !safe.startsWith('blob:')) {
      paths.add(safe)
    }
  }

  pushImg(course.coverImage)
  for (const w of course.targetWords) {
    pushImg(w.image)
    pushAud(w.audio)
  }
  for (const s of course.scenes) {
    pushImg(s.coverImage)
    for (const sp of s.speakers) pushImg(sp.avatar)
    for (const seg of s.segments) {
      pushImg(seg.image)
      pushAud(seg.audio)
    }
    for (const p of s.passages) {
      pushImg(p.image)
      pushAud(p.audio)
    }
    for (const q of s.quizzes) {
      pushImg(q.image)
      pushAud(q.audio)
      for (const opt of q.options || []) pushImg(opt.image)
    }
  }
  return Array.from(paths)
}

export function exportCourseAsJsonBlob(course: Course): Blob {
  return new Blob([JSON.stringify(course, null, 2)], { type: 'application/json;charset=utf-8' })
}

export async function exportCourseAsZipBlob(record: StoredCourseRecord): Promise<Blob> {
  const zip = new JSZip()
  const folder = zip.folder(record.courseId) || zip
  folder.file('course.json', JSON.stringify(record.course, null, 2))

  const db = await getDb()
  const storedAssets = await db.getAllFromIndex('assets', 'by-course', record.courseId)
  const bundledPaths = new Set<string>()

  for (const asset of storedAssets) {
    folder.file(asset.path, asset.blob)
    bundledPaths.add(asset.path)
  }

  // For preset courses, also try fetching relative assets from basePath so exported ZIP is self-contained
  if (record.basePath) {
    const relPaths = collectCourseRelativeAssets(record.course)
    for (const rel of relPaths) {
      if (bundledPaths.has(rel)) continue
      try {
        const cleanBase = record.basePath.endsWith('/') ? record.basePath : `${record.basePath}/`
        const resp = await fetch(`${cleanBase}${rel}`)
        if (resp.ok) {
          const blob = await resp.blob()
          folder.file(rel, blob)
        }
      } catch {
        // Ignore missing optional assets gracefully
      }
    }
  }

  return zip.generateAsync({ type: 'blob' })
}
