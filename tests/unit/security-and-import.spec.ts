import { beforeEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import JSZip from 'jszip'
import type { Course } from '@/types'
import { sanitizeAudioSrc, sanitizeImageSrc, sanitizeZipEntryPath } from '@/utils/security'
import { validateCourseData } from '@/services/schemaValidator'
import { importCourseJsonText, importCourseZipFile } from '@/services/courseImporter'
import { getDb, resetDbConnectionForTests } from '@/services/db'

const demoCourseRaw = fs.readFileSync(path.resolve('public/courses/demo-course/course.json'), 'utf-8')
const demoCourse = JSON.parse(demoCourseRaw) as Course

describe('Security Sanitization, Schema Validation & Course Importer', () => {
  beforeEach(async () => {
    await resetDbConnectionForTests()
  })

  it('blocks dangerous URL schemes and path traversal while allowing safe local/https/data assets', () => {
    expect(sanitizeImageSrc('javascript:alert(1)')).toBeNull()
    expect(sanitizeImageSrc('data:text/html;base64,PHNjcmlwdD4=')).toBeNull()
    expect(sanitizeImageSrc('../../../etc/passwd')).toBeNull()
    expect(sanitizeImageSrc('/absolute/root/img.png')).toBeNull()
    expect(sanitizeAudioSrc('file:///C:/Windows/win.ini')).toBeNull()

    expect(sanitizeImageSrc('images/scene-01.svg')).toBe('images/scene-01.svg')
    expect(sanitizeImageSrc('https://cdn.example.com/pic.webp')).toBe('https://cdn.example.com/pic.webp')
    expect(sanitizeImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=')
    expect(sanitizeAudioSrc('audio/seg-01.mp3')).toBe('audio/seg-01.mp3')
  })

  it('rejects Zip-Slip traversal paths', () => {
    expect(sanitizeZipEntryPath('../../evil.js')).toBeNull()
    expect(sanitizeZipEntryPath('course/../secret.json')).toBeNull()
    expect(sanitizeZipEntryPath('C:\\Windows\\system.ini')).toBeNull()
    expect(sanitizeZipEntryPath('demo-course/images/cover.svg')).toBe('demo-course/images/cover.svg')
  })

  it('validates demo-course cleanly and rejects unsupported schemaVersion or unsafe URLs', () => {
    expect(validateCourseData(demoCourse).valid).toBe(true)

    const badVersion = { ...demoCourse, schemaVersion: '2.0.0' }
    const badVersionRes = validateCourseData(badVersion)
    expect(badVersionRes.valid).toBe(false)
    expect(badVersionRes.issues.some((i) => i.path === '/schemaVersion')).toBe(true)

    const xssImage = { ...demoCourse, coverImage: 'javascript:alert(1)' }
    const xssRes = validateCourseData(xssImage)
    expect(xssRes.valid).toBe(false)
  })

  it('imports JSON & ZIP packages into IndexedDB and preserves user favorite flag on courseId update', async () => {
    const res1 = await importCourseJsonText(demoCourseRaw, 'demo.json')
    expect(res1.success).toBe(true)
    expect(res1.courseId).toBe('demo-course')

    // Mark course as favorite
    const db = await getDb()
    const rec = await db.get('courses', 'demo-course')
    expect(rec).toBeTruthy()
    await db.put('courses', { ...rec!, favorite: true })

    // Re-import via ZIP with updated title and bundled SVG asset
    const updatedCourse = { ...demoCourse, title: 'Updated Global Operations v2' }
    const zip = new JSZip()
    zip.file('demo-course/course.json', JSON.stringify(updatedCourse))
    zip.file('demo-course/images/course-cover.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>')
    const zipBlob = await zip.generateAsync({ type: 'blob' })

    const res2 = await importCourseZipFile(zipBlob, 'demo-v2.zip')
    expect(res2.success).toBe(true)
    expect(res2.updated).toBe(true)
    expect(res2.assetCount).toBe(1)

    const after = await db.get('courses', 'demo-course')
    expect(after?.favorite).toBe(true)
    expect(after?.course.title).toBe('Updated Global Operations v2')
  })

  it('rejects a malicious ZIP containing path traversal entries', async () => {
    const zip = new JSZip()
    zip.file('course.json', demoCourseRaw)
    zip.file('../../evil.png', 'malicious')
    const zipBlob = await zip.generateAsync({ type: 'blob' })

    const outcome = await importCourseZipFile(zipBlob, 'evil.zip')
    expect(outcome.success).toBe(false)
    expect(outcome.error).toMatch(/unsafe ZIP entry/i)
  })
})
