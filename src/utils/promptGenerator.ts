export interface PromptGeneratorOptions {
  courseId: string
  courseTopicHint: string
  targetWords: string[]
  unmasteredWords: string[]
  sceneCount: number
  difficultyLabel: string
  difficultyLevel: number
  cefr: string
  toeicRange: string
  durationRangeMinutes: string
  imageStrategy: 'per-paragraph' | 'key-moments'
  generateTtsAudio: boolean
  includeBilingualSubtitles: boolean
  includeQuizzes: boolean
  weaveUnmasteredWords: boolean
}

export function generateCoursePrompt(opts: PromptGeneratorOptions): string {
  const cleanedTarget = opts.targetWords.map((w) => w.trim()).filter(Boolean)
  const cleanedUnmastered = opts.weaveUnmasteredWords
    ? opts.unmasteredWords.map((w) => w.trim()).filter(Boolean)
    : []

  const imageGuidance =
    opts.imageStrategy === 'per-paragraph'
      ? 'Provide a meaningful, scene-relevant illustration for every paragraph (`paragraphIndex`) plus every scene cover image.'
      : 'Use distinct backgrounds for key actions, close-ups, and changes of setting.'

  const audioGuidance = opts.generateTtsAudio
    ? 'Generate real TTS audio files (e.g. `audio/scene-01-seg-01.mp3`) and populate `segment.audio` and `quiz.audio`, while also filling `quiz.audioTextEn` as fallback.'
    : 'You may leave `segment.audio` and `quiz.audio` as `null` (VocabVerse AI will use Web Speech API with speaker accent/gender hints), and ALWAYS populate `quiz.audioTextEn` for listening questions.'

  return `# VocabVerse AI — Course Generation Prompt

You are an expert English curriculum designer, fiction/non-fiction writer, and TOEIC Listening & Reading test author.
Generate a complete, valid **VocabVerse AI v1.0.0** course package in strict JSON format conforming to \`src/schemas/course.schema.json\` and \`docs/CONTENT_GENERATION_GUIDE.md\`.

## 1. Course Parameters
- **Suggested \`courseId\`**: \`${opts.courseId || 'course-custom-01'}\` (must match \`^[a-z0-9][a-z0-9_-]{2,63}$\`)
- **Theme / Domain Hint**: ${opts.courseTopicHint || 'Freely design diverse, engaging real-world and imaginative scenarios'}
- **Schema Version**: \`"1.0.0"\`
- **Total Scenes**: ${opts.sceneCount} scenes (MUST include at least 1 TOEIC Listening & Reading mock exam scene with \`"isToeicExam": true\` and \`"type": "toeic-mock-exam"\`)
- **Non-TOEIC Scene Creativity**: Freely invent the genres, characters, settings, and formats for the remaining ${Math.max(1, opts.sceneCount - 1)} scenes (e.g., mystery drama, sci-fi dialogue, investigative journalism, business negotiation, tech podcast, travel documentary, debate, interview, historical narrative, news report, workplace status update). Set dynamic \`type\`, \`typeLabel\`, and \`typeLabelZh\` for each scene.
- **Difficulty**: \`${opts.difficultyLabel}\` (CEFR: \`${opts.cefr}\`, TOEIC Range: \`${opts.toeicRange}\`, Level: \`${opts.difficultyLevel}\` on 1-5 scale)
- **Target Play Duration per Scene**: ${opts.durationRangeMinutes} minutes
- **Bilingual Subtitles**: ${opts.includeBilingualSubtitles ? 'Required — every segment must include accurate natural `textEn` and `textZh`.' : 'Include `textEn` and concise `textZh` translation.'}
- **Image Strategy**: ${imageGuidance} Include at least 25 distinct images per scene, including one cover and at least 24 synchronized segment backgrounds. Assign a relevant image to every segment with more than one English word. One-word replies may omit it. Consecutive lines on the same subject may share a frame, counted only once. Prefer original 3840×2160 16:9 WebP, inspect fullscreen clarity, and report actual image resolution.
- **Audio Strategy**: ${audioGuidance}
- **Plain English**: Outside the supplied target words, prefer common words and clear phrasing. Keep each English segment to one or two sentences with matching Chinese. Explain essential technical terms simply.
- **Story and topic**: Give each scene a concrete problem, stakes, and a turn. Where relevant, weave the learner’s current cloud computing topics into the action.
- **Quizzes**: ${opts.includeQuizzes ? 'Include 4-8 varied quizzes per non-TOEIC scene (using multiple question types such as single-choice, multiple-choice, true-false, fill-in-blank, word-meaning-match, image-to-word, audio-to-word, reading-comprehension, listening-comprehension, en-to-zh, zh-to-en, free-sentence) AND a comprehensive multi-part TOEIC mock exam in the TOEIC scene.' : 'Include TOEIC exam items in the TOEIC scene and at least 2 quick check questions per scene.'}

## 2. Target Vocabulary (${cleanedTarget.length} words)
Every target word MUST appear naturally in the **actual learning content** (segments, passages, or quiz stems/options — NOT only inside explanations or glossary) of **every scene** whenever natural, targeting near 100% coverage (${cleanedTarget.length} × ${opts.sceneCount} = ${cleanedTarget.length * opts.sceneCount} word-scene slots).

Target words list:
${cleanedTarget.map((w, i) => `${i + 1}. ${w}`).join('\n')}
${
  cleanedUnmastered.length > 0
    ? `\n## 2.1 Bonus Review Words (Previously Unmastered)\nWeave these previously unmastered words naturally across the scenes as reinforcement:\n${cleanedUnmastered.map((w) => `- ${w}`).join('\n')}\n`
    : ''
}

## 3. Mandatory Schema & Quality Rules
1. **Valid JSON Schema v1.0.0**:
   - Top-level required keys: \`schemaVersion\`, \`courseId\`, \`title\`, \`titleZh\`, \`description\`, \`createdAt\`, \`updatedAt\`, \`difficulty\`, \`estimatedDurationSeconds\`, \`coverImage\`, \`targetWords\`, \`scenes\`, \`metadata\`.
   - Every \`targetWord\` must include: \`id\`, \`lemma\`, \`phonetic\`, \`partOfSpeech\`, \`meanings\` (array of \`{ zh, en?, partOfSpeech? }\`), \`definitionEn\`, \`forms\` (ALL inflections/derived forms actually used in the text!), \`collocations\` (array of \`{ en, zh }\`).
   - Every \`scene\` must include: \`id\`, \`type\`, \`typeLabel\`, \`typeLabelZh\`, \`isToeicExam\`, \`title\`, \`titleZh\`, \`description\`, \`coverImage\`, \`estimatedDurationSeconds\`, \`speakers\`, \`segments\`, \`passages\`, \`quizzes\`, \`targetWordIds\`.
   - Every \`segment\` must include: \`id\`, \`paragraphIndex\`, \`speakerId\`, \`textEn\`, \`textZh\`, \`image\`, \`audio\`, \`durationSeconds\`, \`targetWordIds\`.
   - Assign distinct \`speakers\` with realistic \`accent\` (\`"en-US"\` | \`"en-GB"\` | \`"en-AU"\`) and \`gender\` (\`"male"\` | \`"female"\`) for multi-voice TTS playback.
2. **TOEIC Mock Exam Scene Requirements**:
   - Set \`"isToeicExam": true\` and \`"type": "toeic-mock-exam"\`.
   - Include \`toeicConfig\` (\`timeLimitMinutes\`, \`listeningPlayLimit\`, \`partsIncluded\`).
   - Cover TOEIC Listening & Reading parts (e.g., Part 1 Photographs, Part 2 Question-Response, Part 3 Conversations, Part 4 Talks, Part 5 Incomplete Sentences, Part 6 Text Completion, Part 7 Single & Multi-Passage Reading with emails/ads/tables/notices/chat logs).
   - For shared listening scripts or shared reading passages, place them in \`scene.passages\` and reference them via \`quiz.passageId\` or \`quiz.passageIds\`.
   - For open-ended questions (\`free-sentence\`), set \`correctAnswer: null\`, provide \`referenceAnswer\`, \`referenceAnswerZh\`, and \`evaluationChecklist\`.
3. **Vocabulary Coverage Verification**:
   - VocabVerse AI independently computes coverage by scanning \`segments\`, \`passages\`, and \`quizzes\` (question/options/audioTextEn) against each word's \`lemma\` and \`forms\`.
   - Always list every irregular or derived surface form you use inside \`targetWord.forms\`.
4. **Asset & Security Rules**:
   - Relative paths only: \`images/<filename>.svg|png|jpg|webp\` and \`audio/<filename>.mp3|wav|ogg\`.
   - Never use \`..\`, absolute paths, \`javascript:\`, or untrusted HTML.
   - If generating local placeholder diagrams in a repo workflow, mark them clearly with \`isPlaceholder: true\` and actual existing local SVG files.
5. **Post-Generation Validation (if running inside this repository with Codex)**:
   - Save course to \`public/courses/<courseId>/course.json\` with assets in \`images/\` and \`audio/\`.
   - Run \`npm run validate:course -- public/courses/<courseId>/course.json\`.
   - Run \`npm run build:course-index\` to register the course in \`public/courses/index.json\`.

## 4. Output Format
Output ONLY valid UTF-8 JSON (or write directly to \`public/courses/${opts.courseId || 'course-custom-01'}/course.json\` if operating in a repository).
`
}
