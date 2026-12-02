#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateCourseFile } from './validate-course.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const COURSES_DIR = path.join(ROOT_DIR, 'public', 'courses')
const INDEX_PATH = path.join(COURSES_DIR, 'index.json')

if (!fs.existsSync(COURSES_DIR)) {
  fs.mkdirSync(COURSES_DIR, { recursive: true })
}

const entries = fs.readdirSync(COURSES_DIR, { withFileTypes: true })
const indexedCourses = []
let hasFailure = false

for (const dirEntry of entries) {
  if (!dirEntry.isDirectory()) continue
  const courseFile = path.join(COURSES_DIR, dirEntry.name, 'course.json')
  if (!fs.existsSync(courseFile)) continue

  const result = validateCourseFile(courseFile)
  if (!result.valid || !result.course) {
    console.error(`[ERROR] Skipping invalid course "${dirEntry.name}":`)
    for (const e of result.errors) console.error(`  - ${e}`)
    hasFailure = true
    continue
  }

  const c = result.course
  indexedCourses.push({
    courseId: c.courseId,
    path: `${dirEntry.name}/course.json`,
    baseDir: dirEntry.name,
    title: c.title,
    titleZh: c.titleZh,
    wordCount: c.targetWords.length,
    sceneCount: c.scenes.length,
    difficulty: c.difficulty,
    updatedAt: c.updatedAt
  })
}

indexedCourses.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))

const indexPayload = {
  generatedAt: new Date().toISOString(),
  schemaVersion: '1.0.0',
  courses: indexedCourses
}

fs.writeFileSync(INDEX_PATH, `${JSON.stringify(indexPayload, null, 2)}\n`, 'utf-8')
console.log(`Built public/courses/index.json with ${indexedCourses.length} course(s).`)

if (hasFailure) {
  process.exit(1)
}
