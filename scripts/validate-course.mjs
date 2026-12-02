#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv from 'ajv'
import addFormats from 'ajv-formats'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const SCHEMA_PATH = path.join(ROOT_DIR, 'src', 'schemas', 'course.schema.json')

const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf-8'))
const ajv = new Ajv({ allErrors: true, strict: false })
addFormats(ajv)
const validateSchema = ajv.compile(schema)

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function buildForms(word) {
  const set = new Set()
  const add = (f) => {
    const t = String(f || '').trim()
    if (t.length >= 2) set.add(t)
  }
  add(word.lemma)
  for (const f of word.forms || []) add(f)
  const lower = word.lemma.trim().toLowerCase()
  if (/^[a-z]+$/.test(lower) && lower.length >= 3) {
    if (/(s|sh|ch|x|z)$/.test(lower)) add(`${lower}es`)
    else if (/[^aeiou]y$/.test(lower)) {
      add(`${lower.slice(0, -1)}ies`)
      add(`${lower.slice(0, -1)}ied`)
    } else add(`${lower}s`)
    if (lower.endsWith('e')) {
      add(`${lower}d`)
      add(!lower.endsWith('ee') ? `${lower.slice(0, -1)}ing` : `${lower}ing`)
    } else {
      add(`${lower}ed`)
      add(`${lower}ing`)
    }
  }
  return Array.from(set).sort((a, b) => b.length - a.length)
}

function extractAssetSrc(asset) {
  if (!asset) return null
  if (typeof asset === 'string') return asset
  if (typeof asset === 'object' && typeof asset.src === 'string') return asset.src
  return null
}

function isSafePath(src) {
  const s = src.trim()
  const lower = s.toLowerCase()
  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:') ||
    lower.startsWith('data:text/')
  ) {
    return false
  }
  if (s.startsWith('https://') || s.startsWith('data:image/') || s.startsWith('data:audio/')) {
    return true
  }
  if (s.startsWith('/') || s.includes('..') || /^[a-zA-Z]:/.test(s)) return false
  return true
}

export function validateCourseFile(courseJsonPath) {
  const absPath = path.resolve(courseJsonPath)
  const courseDir = path.dirname(absPath)
  const errors = []
  const warnings = []

  if (!fs.existsSync(absPath)) {
    return { valid: false, errors: [`File not found: ${absPath}`], warnings, coverage: null }
  }

  let course
  try {
    course = JSON.parse(fs.readFileSync(absPath, 'utf-8'))
  } catch (err) {
    return { valid: false, errors: [`Invalid JSON: ${err.message}`], warnings, coverage: null }
  }

  const ok = validateSchema(course)
  if (!ok && validateSchema.errors) {
    for (const err of validateSchema.errors) {
      errors.push(`Schema ${err.instancePath || '/'}: ${err.message} ${JSON.stringify(err.params)}`)
    }
  }

  if (typeof course.schemaVersion === 'string') {
    const major = Number(course.schemaVersion.split('.')[0])
    if (major !== 1) {
      errors.push(`Unsupported schemaVersion major "${course.schemaVersion}" (expected 1.x.x).`)
    }
  }

  // Unique ID checks & asset verification
  const wordIds = new Set()
  for (const w of course.targetWords || []) {
    if (wordIds.has(w.id)) errors.push(`Duplicate targetWord id: ${w.id}`)
    wordIds.add(w.id)
  }

  const checkAsset = (asset, label) => {
    const src = extractAssetSrc(asset)
    if (!src) return
    if (!isSafePath(src)) {
      errors.push(`Unsafe asset path at ${label}: "${src}"`)
      return
    }
    if (!src.startsWith('http') && !src.startsWith('data:')) {
      const full = path.join(courseDir, src)
      if (!fs.existsSync(full)) {
        warnings.push(`Missing local asset file at ${label}: "${src}"`)
      }
    }
  }

  checkAsset(course.coverImage, 'course.coverImage')

  const sceneIds = new Set()
  let hasToeic = false
  for (const scene of course.scenes || []) {
    if (sceneIds.has(scene.id)) errors.push(`Duplicate scene id: ${scene.id}`)
    sceneIds.add(scene.id)
    if (scene.isToeicExam || scene.type === 'toeic-mock-exam') hasToeic = true
    checkAsset(scene.coverImage, `scene[${scene.id}].coverImage`)

    const segIds = new Set()
    for (const seg of scene.segments || []) {
      if (segIds.has(seg.id)) errors.push(`Duplicate segment id "${seg.id}" in scene "${scene.id}"`)
      segIds.add(seg.id)
      checkAsset(seg.image, `scene[${scene.id}].segment[${seg.id}].image`)
      checkAsset(seg.audio, `scene[${scene.id}].segment[${seg.id}].audio`)
    }

    const quizIds = new Set()
    for (const q of scene.quizzes || []) {
      if (quizIds.has(q.id)) errors.push(`Duplicate quiz id "${q.id}" in scene "${scene.id}"`)
      quizIds.add(q.id)
      checkAsset(q.image, `scene[${scene.id}].quiz[${q.id}].image`)
      checkAsset(q.audio, `scene[${scene.id}].quiz[${q.id}].audio`)
    }
  }

  if (!hasToeic) {
    warnings.push('No TOEIC mock exam scene found (recommended: at least 1 scene with isToeicExam: true).')
  }

  // Independent Vocabulary Coverage Verification
  const targetWords = course.targetWords || []
  const scenes = course.scenes || []
  const matchers = targetWords.map((w) => {
    const forms = buildForms(w)
    const regex = new RegExp(`(?<![A-Za-z0-9])(${forms.map(escapeRegExp).join('|')})(?![A-Za-z0-9])`, 'gi')
    return { word: w, regex }
  })

  let coveredSlots = 0
  const sceneStats = []
  const missingByWord = new Map(targetWords.map((w) => [w.lemma, 0]))

  for (const scene of scenes) {
    const contentChunks = []
    for (const seg of scene.segments || []) contentChunks.push(seg.textEn || '')
    for (const p of scene.passages || []) {
      contentChunks.push(p.title || '', p.textEn || '')
      if (p.tableData) {
        contentChunks.push(p.tableData.headers.join(' '))
        for (const r of p.tableData.rows) contentChunks.push(r.join(' '))
      }
      if (p.chatMessages) {
        for (const m of p.chatMessages) contentChunks.push(m.textEn || '')
      }
    }
    for (const q of scene.quizzes || []) {
      contentChunks.push(q.question || '', q.audioTextEn || '')
      for (const opt of q.options || []) contentChunks.push(opt.textEn || '')
    }
    const combinedText = contentChunks.join('\n')

    let sceneCovered = 0
    for (const m of matchers) {
      m.regex.lastIndex = 0
      if (m.regex.test(combinedText)) {
        sceneCovered++
        coveredSlots++
        missingByWord.set(m.word.lemma, (missingByWord.get(m.word.lemma) || 0) + 1)
      }
    }
    sceneStats.push({
      sceneId: scene.id,
      covered: sceneCovered,
      total: targetWords.length,
      rate: targetWords.length ? sceneCovered / targetWords.length : 0
    })
  }

  const idealSlots = targetWords.length * scenes.length
  const overallRate = idealSlots > 0 ? coveredSlots / idealSlots : 0
  const zeroWords = Array.from(missingByWord.entries())
    .filter(([, count]) => count === 0)
    .map(([lemma]) => lemma)

  if (zeroWords.length > 0) {
    warnings.push(`Words with 0 real content occurrences across course: ${zeroWords.join(', ')}`)
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    course,
    coverage: {
      totalWords: targetWords.length,
      totalScenes: scenes.length,
      coveredSlots,
      idealSlots,
      overallRate,
      sceneStats
    }
  }
}

// Run as CLI if executed directly
const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (isDirectRun) {
  const targetArg = process.argv[2]
  if (!targetArg) {
    console.error('Usage: node scripts/validate-course.mjs <path/to/course.json>')
    process.exit(1)
  }

  const res = validateCourseFile(targetArg)
  console.log(`\n=== VocabVerse AI Course Validation: ${targetArg} ===`)
  if (res.coverage) {
    console.log(
      `Verified Coverage: ${res.coverage.coveredSlots}/${res.coverage.idealSlots} slots (${(res.coverage.overallRate * 100).toFixed(1)}%)`
    )
    for (const s of res.coverage.sceneStats) {
      console.log(`  - ${s.sceneId}: ${s.covered}/${s.total} words (${(s.rate * 100).toFixed(1)}%)`)
    }
  }

  if (res.warnings.length) {
    console.log(`\nWarnings (${res.warnings.length}):`)
    for (const w of res.warnings) console.log(`  [WARN] ${w}`)
  }

  if (res.errors.length) {
    console.error(`\nErrors (${res.errors.length}):`)
    for (const e of res.errors) console.error(`  [ERROR] ${e}`)
    process.exit(1)
  }

  console.log('\nPASS: Course JSON conforms to VocabVerse AI Schema v1.0.0.\n')
}
