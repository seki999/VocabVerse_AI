import Ajv from 'ajv'
import addFormats from 'ajv-formats'
import courseSchema from '@/schemas/course.schema.json'
import type { Course } from '@/types'
import {
  isSupportedSchemaVersion,
  normalizeAudioAsset,
  normalizeImageAsset,
  sanitizeAudioSrc,
  sanitizeImageSrc
} from '@/utils/security'
import { isToeicScene } from '@/utils/format'

export interface CourseValidationIssue {
  severity: 'error' | 'warning'
  path: string
  message: string
}

export interface CourseValidationResult {
  valid: boolean
  issues: CourseValidationIssue[]
  course?: Course
}

const ajv = new Ajv({ allErrors: true, strict: false })
addFormats(ajv)
const validateFn = ajv.compile(courseSchema)

export function validateCourseData(raw: unknown): CourseValidationResult {
  const issues: CourseValidationIssue[] = []

  const schemaOk = validateFn(raw)
  if (!schemaOk && validateFn.errors) {
    for (const err of validateFn.errors) {
      issues.push({
        severity: 'error',
        path: err.instancePath || '/',
        message: `${err.message || 'Schema validation error'}${err.params ? ` (${JSON.stringify(err.params)})` : ''}`
      })
    }
  }

  if (!raw || typeof raw !== 'object') {
    return { valid: false, issues }
  }

  const course = raw as Course

  // Version compatibility check
  if (typeof course.schemaVersion === 'string') {
    const ver = isSupportedSchemaVersion(course.schemaVersion)
    if (!ver.supported) {
      issues.push({
        severity: 'error',
        path: '/schemaVersion',
        message: ver.reason || 'Unsupported schema version.'
      })
    }
  }

  // Unique targetWord IDs
  const wordIds = new Set<string>()
  if (Array.isArray(course.targetWords)) {
    course.targetWords.forEach((w, idx) => {
      if (wordIds.has(w.id)) {
        issues.push({
          severity: 'error',
          path: `/targetWords/${idx}/id`,
          message: `Duplicate targetWord id "${w.id}".`
        })
      }
      wordIds.add(w.id)

      const img = normalizeImageAsset(w.image)
      if (img && !sanitizeImageSrc(img.src)) {
        issues.push({
          severity: 'error',
          path: `/targetWords/${idx}/image`,
          message: `Unsafe or invalid image path "${img.src}".`
        })
      }
    })
  }

  // Cover image safety check
  const cover = normalizeImageAsset(course.coverImage)
  if (cover && !sanitizeImageSrc(cover.src)) {
    issues.push({
      severity: 'error',
      path: '/coverImage',
      message: `Unsafe or invalid coverImage path "${cover.src}".`
    })
  }

  // Scene integrity checks
  const sceneIds = new Set<string>()
  let hasToeic = false

  if (Array.isArray(course.scenes)) {
    course.scenes.forEach((scene, sIdx) => {
      if (sceneIds.has(scene.id)) {
        issues.push({
          severity: 'error',
          path: `/scenes/${sIdx}/id`,
          message: `Duplicate scene id "${scene.id}".`
        })
      }
      sceneIds.add(scene.id)

      if (isToeicScene(scene)) {
        hasToeic = true
      }

      const sceneCover = normalizeImageAsset(scene.coverImage)
      if (sceneCover && !sanitizeImageSrc(sceneCover.src)) {
        issues.push({
          severity: 'error',
          path: `/scenes/${sIdx}/coverImage`,
          message: `Unsafe or invalid scene coverImage "${sceneCover.src}".`
        })
      }

      const segIds = new Set<string>()
      for (const [segIdx, seg] of (scene.segments || []).entries()) {
        if (segIds.has(seg.id)) {
          issues.push({
            severity: 'error',
            path: `/scenes/${sIdx}/segments/${segIdx}/id`,
            message: `Duplicate segment id "${seg.id}" in scene "${scene.id}".`
          })
        }
        segIds.add(seg.id)

        const segImg = normalizeImageAsset(seg.image)
        if (segImg && !sanitizeImageSrc(segImg.src)) {
          issues.push({
            severity: 'error',
            path: `/scenes/${sIdx}/segments/${segIdx}/image`,
            message: `Unsafe image URL "${segImg.src}".`
          })
        }
        const segAud = normalizeAudioAsset(seg.audio)
        if (segAud && !sanitizeAudioSrc(segAud.src)) {
          issues.push({
            severity: 'error',
            path: `/scenes/${sIdx}/segments/${segIdx}/audio`,
            message: `Unsafe audio URL "${segAud.src}".`
          })
        }
      }

      const quizIds = new Set<string>()
      for (const [qIdx, q] of (scene.quizzes || []).entries()) {
        if (quizIds.has(q.id)) {
          issues.push({
            severity: 'error',
            path: `/scenes/${sIdx}/quizzes/${qIdx}/id`,
            message: `Duplicate quiz id "${q.id}" in scene "${scene.id}".`
          })
        }
        quizIds.add(q.id)

        const qImg = normalizeImageAsset(q.image)
        if (qImg && !sanitizeImageSrc(qImg.src)) {
          issues.push({
            severity: 'error',
            path: `/scenes/${sIdx}/quizzes/${qIdx}/image`,
            message: `Unsafe quiz image URL "${qImg.src}".`
          })
        }
        const qAud = normalizeAudioAsset(q.audio)
        if (qAud && !sanitizeAudioSrc(qAud.src)) {
          issues.push({
            severity: 'error',
            path: `/scenes/${sIdx}/quizzes/${qIdx}/audio`,
            message: `Unsafe quiz audio URL "${qAud.src}".`
          })
        }
      }
    })

    if (!hasToeic) {
      issues.push({
        severity: 'warning',
        path: '/scenes',
        message: 'Course does not contain a TOEIC mock exam scene (recommended: at least 1 TOEIC scene).'
      })
    }
  }

  const hasErrors = issues.some((i) => i.severity === 'error')
  return {
    valid: !hasErrors,
    issues,
    course: hasErrors ? undefined : course
  }
}
