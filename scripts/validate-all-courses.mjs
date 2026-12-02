#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateCourseFile } from './validate-course.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const COURSES_DIR = path.join(ROOT_DIR, 'public', 'courses')

if (!fs.existsSync(COURSES_DIR)) {
  console.log('No public/courses directory found.')
  process.exit(0)
}

const dirs = fs.readdirSync(COURSES_DIR, { withFileTypes: true }).filter((d) => d.isDirectory())
let passed = 0
let failed = 0

for (const d of dirs) {
  const courseFile = path.join(COURSES_DIR, d.name, 'course.json')
  if (!fs.existsSync(courseFile)) continue

  const res = validateCourseFile(courseFile)
  if (res.valid) {
    passed++
    const pct = res.coverage ? `${(res.coverage.overallRate * 100).toFixed(1)}%` : 'N/A'
    console.log(`[PASS] ${d.name} — verified coverage ${pct} (${res.warnings.length} warning(s))`)
  } else {
    failed++
    console.error(`[FAIL] ${d.name}:`)
    for (const err of res.errors) console.error(`  - ${err}`)
  }
}

console.log(`\nValidation summary: ${passed} passed, ${failed} failed.`)
if (failed > 0) process.exit(1)
