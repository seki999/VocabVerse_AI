# VocabVerse AI — External AI Course Generation Prompt Template

Copy and paste the template below into **Codex**, **ChatGPT**, **Gemini**, or another capable AI model. Replace the bracketed placeholders (`{{...}}`) with your 50 words and preferences.

> If running **Codex** directly inside the VocabVerse AI repository, tell Codex to read `src/schemas/course.schema.json` and `docs/CONTENT_GENERATION_GUIDE.md`, write the files directly to `public/courses/{{COURSE_ID}}/`, and execute the validation & index scripts at the end.

---

```markdown
# Task: Generate a Complete VocabVerse AI v1.0.0 Multi-Scene English Course

Read `src/schemas/course.schema.json` and `docs/CONTENT_GENERATION_GUIDE.md` in this repository (if available) and generate a complete, schema-compliant VocabVerse AI course.

## 1. Course Configuration
- **courseId**: `{{COURSE_ID}}` (lowercase slug, e.g., `toeic-set-01`)
- **Theme / Creative Direction**: {{THEME_OR_FREE_CHOICE}}
- **schemaVersion**: `"1.0.0"`
- **Number of Scenes**: {{SCENE_COUNT_DEFAULT_7}} (MUST include at least 1 TOEIC L&R Mock Exam scene with `"isToeicExam": true` and `"type": "toeic-mock-exam"`)
- **English Difficulty**: {{DIFFICULTY_DEFAULT_TOEIC_800_900}} (e.g., `TOEIC 800-900`, `CEFR: C1`, `level: 4`)
- **Target Duration per Scene**: {{DURATION_DEFAULT_5_TO_10_MINUTES}}
- **Bilingual Subtitles**: Required (`textEn` + natural idiomatic `textZh` on every segment)
- **Image Strategy**: Provide at least 25 distinct images for every scene, including the TOEIC scene. Use one `scene.coverImage` and at least 24 `segments[].image` backgrounds synchronized to specific lines. Prefer native 3840×2160 16:9 WebP for a typical 32-inch 4K display. Inspect clarity in fullscreen and report actual source resolution. Favor distinct photo-style close-ups of objects, materials, and actions from the scene alongside establishing shots. Assign a relevant image to every segment containing more than one English word. A one-word reply may skip it. Consecutive lines about the same subject may share a frame. Repeated references, crops, or resizes of one frame do not count toward the minimum. Include any TOEIC Part 1 item photos separately. Reference them via relative paths `images/<name>.webp` (or `.svg` schematics clearly marked `isPlaceholder: true` if photographic image generation is unavailable).
- **Audio Strategy**: {{AUDIO_STRATEGY_TTS_OR_NULL}} (If no audio files are generated, set `audio: null` and ALWAYS provide `quiz.audioTextEn` for every listening/audio quiz.)

## 2. Target Vocabulary List (50 Words)
{{PASTE_YOUR_50_WORDS_HERE}}

### Optional Reinforcement Words (Previously Unmastered)
{{OPTIONAL_UNMASTERED_WORDS_OR_NONE}}

## 3. Strict Pedagogical & Technical Requirements
1. **Dynamic, Diverse Non-TOEIC Scenes**:
   - Freely invent genres, plots, characters, and settings for all non-TOEIC scenes (e.g., investigative podcast, sci-fi survival dialogue, courtroom/business negotiation, mystery drama, historical documentary, urban journalism, career interview, lively debate, news report, workplace status update).
   - Tell an engaging story with a problem, stakes, and a turn. When relevant, weave the learner’s current cloud computing topic into the action.
   - Use common English outside the supplied words. Teach essential technical terms in plain English. Keep each English segment to one or two sentences with a matching Chinese subtitle.
   - Set custom `type`, `typeLabel`, and `typeLabelZh` on every scene.
   - Define 2–4 distinct `speakers` per scene with varied `accent` (`"en-US"`, `"en-GB"`, `"en-AU"`) and `gender` (`"male"`, `"female"`).
2. **Real Text Vocabulary Coverage (~100% Target)**:
   - Aim for every target word to appear naturally in the **actual learning content** (`segments[].textEn`, `passages[]`, or `quizzes[].question/options/audioTextEn`) of **every scene** (50 words × 7 scenes = 350 coverage slots).
   - Do NOT rely on `explanationEn` or glossary examples for coverage—VocabVerse AI excludes explanation-only mentions when calculating verified coverage.
   - List every inflected or derived form you use inside `targetWord.forms` (plural, past tense, participle, noun/adjective variants).
3. **Comprehensive TOEIC Mock Exam Scene**:
   - Include `isToeicExam: true`, `type: "toeic-mock-exam"`, and `toeicConfig`.
   - Include a balanced mix of TOEIC L&R parts (Part 1 Photographs, Part 2 Question-Response, Part 3 Conversations, Part 4 Talks, Part 5 Incomplete Sentences, Part 6 Text Completion, Part 7 Single & Multi-Passage Reading with emails/tables/notices/ads/chat logs).
   - Store shared listening transcripts in `passages` (`format: "listening-script"`) linked to multi-speaker `segments` via `segmentIds`.
   - Store multi-passage Part 7 sets using `groupId` and link them via `quiz.passageIds`.
4. **General Scene Quizzes**:
   - Include 4–6 varied questions per non-TOEIC scene using a mix of `single-choice`, `multiple-choice`, `true-false`, `fill-in-blank`, `word-meaning-match`, `image-to-word`, `audio-to-word`, `reading-comprehension`, `listening-comprehension`, `en-to-zh`, `zh-to-en`, and `free-sentence`.
   - For `free-sentence` and open-ended translation items, set `correctAnswer: null` and include `referenceAnswer`, `referenceAnswerZh`, and `evaluationChecklist`.
5. **Security & Validity**:
   - Relative asset paths only (`images/...`, `audio/...`). No `..`, no absolute paths, no `javascript:` URLs, no raw HTML tags.
   - Ensure every `id` (`targetWord.id`, `scene.id`, `segment.id`, `passage.id`, `quiz.id`) is unique and stable.

## 4. Repository Registration Steps (When Executing in Repo with Codex)
1. Write course JSON to `public/courses/{{COURSE_ID}}/course.json` and place any generated image/audio files in `public/courses/{{COURSE_ID}}/images/` and `public/courses/{{COURSE_ID}}/audio/`.
2. Run:
   - `npm run validate:course -- public/courses/{{COURSE_ID}}/course.json`
   - `npm run build:course-index`
   - `npm run validate:courses`
3. Fix any schema errors, missing asset warnings, or missing word-scene coverage gaps until validation passes cleanly.
```
