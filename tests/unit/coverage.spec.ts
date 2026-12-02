import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import type { Course } from '@/types'
import { computeCourseCoverage, tokenizeTextWithTargetWords } from '@/utils/coverage'

const demoCoursePath = path.resolve('public/courses/demo-course/course.json')
const demoCourse = JSON.parse(fs.readFileSync(demoCoursePath, 'utf-8')) as Course

describe('Vocabulary Coverage Engine', () => {
  it('independently verifies 100% (84/84) coverage on demo-course', () => {
    const report = computeCourseCoverage(demoCourse)
    expect(report.totalWords).toBe(12)
    expect(report.totalScenes).toBe(7)
    expect(report.idealSlots).toBe(84)
    expect(report.coveredSlots).toBe(84)
    expect(report.overallCoverageRate).toBe(1)
    expect(report.uncoveredWordIds).toHaveLength(0)
    expect(report.coverageMismatchWarning).toBe(false)
  })

  it('distinguishes real content occurrences from explanation-only occurrences and flags misleading declared rates', () => {
    const synthetic: Course = {
      ...demoCourse,
      courseId: 'synthetic-coverage-test',
      metadata: { declaredCoverageRate: 1.0 },
      targetWords: [
        {
          ...demoCourse.targetWords[0],
          id: 'w-rate',
          lemma: 'rate',
          forms: ['rate', 'rates']
        },
        {
          ...demoCourse.targetWords[1],
          id: 'w-ghost',
          lemma: 'ephemeral',
          forms: ['ephemeral']
        }
      ],
      scenes: [
        {
          ...demoCourse.scenes[0],
          id: 'sc-1',
          segments: [
            {
              id: 'seg-1',
              textEn: 'We operate smoothly at high speed.', // contains 'operate' — MUST NOT match 'rate'
              textZh: '我们高速顺畅运行。',
              durationSeconds: 4,
              targetWordIds: []
            }
          ],
          passages: [],
          quizzes: [
            {
              id: 'q-1',
              type: 'single-choice',
              question: 'What is our speed?',
              options: [{ id: 'A', textEn: 'High speed' }],
              correctAnswer: 'A',
              explanationEn: 'Note: ephemeral and rate appear ONLY inside explanation text!',
              explanationZh: '仅出现在解析中',
              targetWordIds: ['w-ghost'],
              relatedSegmentIds: []
            }
          ],
          targetWordIds: ['w-rate', 'w-ghost']
        }
      ]
    }

    const report = computeCourseCoverage(synthetic)
    expect(report.matrix['w-rate']['sc-1'].covered).toBe(false)
    expect(report.matrix['w-rate']['sc-1'].contentCount).toBe(0)
    expect(report.matrix['w-rate']['sc-1'].explanationOnlyCount).toBe(1)

    expect(report.matrix['w-ghost']['sc-1'].covered).toBe(false)
    expect(report.matrix['w-ghost']['sc-1'].explanationOnlyCount).toBe(1)

    expect(report.overallCoverageRate).toBe(0)
    expect(report.coverageMismatchWarning).toBe(true)
    expect(report.uncoveredWordIds).toEqual(['w-rate', 'w-ghost'])
  })

  it('safely tokenizes text with inflected target words without producing raw HTML', () => {
    const tokens = tokenizeTextWithTargetWords(
      'Auditors scrutinized the allocation <script>alert(1)</script> carefully.',
      demoCourse.targetWords
    )
    const matchedIds = tokens.filter((t) => t.wordId).map((t) => t.wordId)
    expect(matchedIds).toEqual(['w-scrutinize', 'w-allocate'])
    expect(tokens.map((t) => t.text).join('')).toBe(
      'Auditors scrutinized the allocation <script>alert(1)</script> carefully.'
    )
  })
})
