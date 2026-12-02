import type {
  Course,
  CourseCoverageReport,
  CoverageOccurrence,
  Scene,
  SceneCoverageSummary,
  TargetWord,
  WordSceneCoverageCell
} from '@/types'

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Generates common English morphological inflections for a single-word lemma,
 * combined with any explicit forms defined in the course JSON.
 */
export function buildWordForms(word: TargetWord): string[] {
  const set = new Set<string>()
  const addForm = (f: string) => {
    const trimmed = f.trim()
    if (trimmed.length >= 2) {
      set.add(trimmed)
    }
  }

  addForm(word.lemma)
  for (const f of word.forms || []) {
    addForm(f)
  }

  // Automatic regular English inflections for single-word lemmas
  const lower = word.lemma.trim().toLowerCase()
  if (/^[a-z]+$/.test(lower) && lower.length >= 3) {
    // Plural / 3rd person singular
    if (/(s|sh|ch|x|z)$/.test(lower)) {
      addForm(`${lower}es`)
    } else if (/[^aeiou]y$/.test(lower)) {
      addForm(`${lower.slice(0, -1)}ies`)
      addForm(`${lower.slice(0, -1)}ied`)
    } else {
      addForm(`${lower}s`)
    }

    // Past & progressive
    if (lower.endsWith('e')) {
      addForm(`${lower}d`)
      if (!lower.endsWith('ee') && !lower.endsWith('ye') && !lower.endsWith('oe')) {
        addForm(`${lower.slice(0, -1)}ing`)
      } else {
        addForm(`${lower}ing`)
      }
    } else {
      addForm(`${lower}ed`)
      addForm(`${lower}ing`)
    }
  }

  // Sort longest first so multi-word phrases and longer inflections match before shorter stems
  return Array.from(set).sort((a, b) => b.length - a.length)
}

export function buildWordRegex(forms: string[]): RegExp | null {
  if (!forms.length) return null
  const pattern = forms.map((f) => escapeRegExp(f)).join('|')
  // Word boundaries ensure "rate" doesn't match inside "operate"
  return new RegExp(`(?<![A-Za-z0-9])(${pattern})(?![A-Za-z0-9])`, 'gi')
}

interface CompiledWordMatcher {
  word: TargetWord
  forms: string[]
  regex: RegExp
}

function compileCourseMatchers(words: TargetWord[]): CompiledWordMatcher[] {
  const matchers: CompiledWordMatcher[] = []
  for (const word of words) {
    const forms = buildWordForms(word)
    const regex = buildWordRegex(forms)
    if (regex) {
      matchers.push({ word, forms, regex })
    }
  }
  return matchers
}

function findMatchesInText(text: string, regex: RegExp): string[] {
  if (!text) return []
  regex.lastIndex = 0
  const matches: string[] = []
  let m: RegExpExecArray | null
  while ((m = regex.exec(text)) !== null) {
    matches.push(m[1] || m[0])
    if (m.index === regex.lastIndex) {
      regex.lastIndex++
    }
  }
  return matches
}

function extractSceneTextBlocks(scene: Scene): Array<{
  sourceType: CoverageOccurrence['sourceType']
  sourceId: string
  segmentId?: string
  textEn: string
  textZh?: string
}> {
  const blocks: Array<{
    sourceType: CoverageOccurrence['sourceType']
    sourceId: string
    segmentId?: string
    textEn: string
    textZh?: string
  }> = []

  // 1. Segments (actual dialogue / narration / transcript learning content)
  for (const seg of scene.segments || []) {
    blocks.push({
      sourceType: 'segment',
      sourceId: seg.id,
      segmentId: seg.id,
      textEn: seg.textEn,
      textZh: seg.textZh
    })
  }

  // 2. Passages (actual reading materials, emails, tables, notices, chat logs)
  for (const p of scene.passages || []) {
    const parts: string[] = []
    if (p.title) parts.push(p.title)
    if (p.textEn) parts.push(p.textEn)
    if (p.tableData) {
      parts.push(p.tableData.headers.join(' '))
      for (const row of p.tableData.rows) {
        parts.push(row.join(' '))
      }
    }
    if (p.chatMessages) {
      for (const msg of p.chatMessages) {
        parts.push(msg.textEn)
      }
    }
    const combined = parts.join('\n').trim()
    if (combined) {
      blocks.push({
        sourceType: 'passage',
        sourceId: p.id,
        textEn: combined,
        textZh: p.textZh
      })
    }
  }

  // 3. Quizzes: separate actual quiz content (question, options, audioTextEn) from explanations!
  for (const q of scene.quizzes || []) {
    const quizContentParts: string[] = [q.question]
    if (q.audioTextEn) quizContentParts.push(q.audioTextEn)
    if (q.options) {
      for (const opt of q.options) {
        quizContentParts.push(opt.textEn)
      }
    }
    blocks.push({
      sourceType: 'quiz-content',
      sourceId: q.id,
      segmentId: q.relatedSegmentIds?.[0],
      textEn: quizContentParts.join(' '),
      textZh: q.questionZh
    })

    // Explanations are tracked separately and do NOT count as real content coverage
    const explanationText = [q.explanationEn, q.referenceAnswer].filter(Boolean).join(' ').trim()
    if (explanationText) {
      blocks.push({
        sourceType: 'explanation-only',
        sourceId: q.id,
        textEn: explanationText,
        textZh: q.explanationZh
      })
    }
  }

  return blocks
}

/**
 * Vocabulary Coverage Engine:
 * Independently verifies actual target word occurrences across every scene's real learning
 * content (segments, passages, quiz prompts/options) using explicit forms + morphological
 * matching. Never blindly trusts declared coverage rates in JSON.
 */
export function computeCourseCoverage(course: Course): CourseCoverageReport {
  const matchers = compileCourseMatchers(course.targetWords)
  const matrix: Record<string, Record<string, WordSceneCoverageCell>> = {}
  const byScene: Record<string, SceneCoverageSummary> = {}
  const byWord: CourseCoverageReport['byWord'] = {}

  for (const w of course.targetWords) {
    matrix[w.id] = {}
    byWord[w.id] = {
      wordId: w.id,
      lemma: w.lemma,
      coveredSceneCount: 0,
      missingSceneIds: [],
      totalContentOccurrences: 0
    }
  }

  let coveredSlots = 0

  for (const scene of course.scenes) {
    const blocks = extractSceneTextBlocks(scene)
    const coveredWordIds: string[] = []
    const missingWordIds: string[] = []

    for (const matcher of matchers) {
      const wordId = matcher.word.id
      const occurrences: CoverageOccurrence[] = []
      let contentCount = 0
      let explanationOnlyCount = 0

      for (const block of blocks) {
        const found = findMatchesInText(block.textEn, matcher.regex)
        if (found.length > 0) {
          if (block.sourceType === 'explanation-only') {
            explanationOnlyCount += found.length
          } else {
            contentCount += found.length
          }
          // Record representative occurrence per block
          occurrences.push({
            sceneId: scene.id,
            sourceType: block.sourceType,
            sourceId: block.sourceId,
            segmentId: block.segmentId,
            matchedForm: found[0],
            textEn: block.textEn,
            textZh: block.textZh
          })
        }
      }

      const covered = contentCount > 0
      matrix[wordId][scene.id] = {
        wordId,
        lemma: matcher.word.lemma,
        sceneId: scene.id,
        contentCount,
        explanationOnlyCount,
        covered,
        occurrences
      }

      if (covered) {
        coveredWordIds.push(wordId)
        coveredSlots++
        byWord[wordId].coveredSceneCount++
        byWord[wordId].totalContentOccurrences += contentCount
      } else {
        missingWordIds.push(wordId)
        byWord[wordId].missingSceneIds.push(scene.id)
      }
    }

    byScene[scene.id] = {
      sceneId: scene.id,
      coveredWordIds,
      missingWordIds,
      coverageRate: course.targetWords.length > 0 ? coveredWordIds.length / course.targetWords.length : 0
    }
  }

  const totalWords = course.targetWords.length
  const totalScenes = course.scenes.length
  const idealSlots = totalWords * totalScenes
  const overallCoverageRate = idealSlots > 0 ? coveredSlots / idealSlots : 0

  const declaredCoverageRate =
    typeof course.metadata?.declaredCoverageRate === 'number'
      ? course.metadata.declaredCoverageRate
      : undefined

  const coverageMismatchWarning =
    declaredCoverageRate !== undefined && Math.abs(declaredCoverageRate - overallCoverageRate) > 0.05

  const uncoveredWordIds = course.targetWords
    .filter((w) => byWord[w.id].totalContentOccurrences === 0)
    .map((w) => w.id)

  return {
    courseId: course.courseId,
    totalWords,
    totalScenes,
    idealSlots,
    coveredSlots,
    overallCoverageRate,
    declaredCoverageRate,
    coverageMismatchWarning,
    matrix,
    byScene,
    byWord,
    uncoveredWordIds
  }
}

export interface HighlightToken {
  text: string
  wordId?: string
  matchedForm?: string
}

/**
 * Safely splits English text into plain tokens and highlighted target-word tokens.
 * Never outputs raw HTML — designed for safe Vue template rendering.
 */
export function tokenizeTextWithTargetWords(
  text: string,
  targetWords: TargetWord[]
): HighlightToken[] {
  if (!text || !targetWords.length) {
    return [{ text }]
  }

  // Build map from lowercase form -> wordId (longest forms take precedence)
  const formToWord = new Map<string, string>()
  const allForms: string[] = []

  for (const word of targetWords) {
    const forms = buildWordForms(word)
    for (const form of forms) {
      const key = form.toLowerCase()
      if (!formToWord.has(key)) {
        formToWord.set(key, word.id)
        allForms.push(form)
      }
    }
  }

  allForms.sort((a, b) => b.length - a.length)
  const regex = buildWordRegex(allForms)
  if (!regex) return [{ text }]

  const tokens: HighlightToken[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    const start = match.index
    const matchedText = match[0]
    if (start > lastIndex) {
      tokens.push({ text: text.slice(lastIndex, start) })
    }
    const wordId = formToWord.get(matchedText.toLowerCase())
    tokens.push({
      text: matchedText,
      wordId,
      matchedForm: matchedText
    })
    lastIndex = start + matchedText.length
    if (match.index === regex.lastIndex) {
      regex.lastIndex++
    }
  }

  if (lastIndex < text.length) {
    tokens.push({ text: text.slice(lastIndex) })
  }

  return tokens
}
