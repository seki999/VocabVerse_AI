# VocabVerse AI — Course Data Schema Reference (`v1.0.0`)

Formal JSON Schema file: [`src/schemas/course.schema.json`](../src/schemas/course.schema.json)

This document defines the versioned contract between the VocabVerse AI web application and external AI course generators (such as Codex, ChatGPT, or Gemini).

---

## 1. Versioning & Compatibility Rules

- `schemaVersion` follows SemVer (`MAJOR.MINOR.PATCH`), currently `"1.0.0"`.
- **Major version (`1.x.x`)**: VocabVerse AI v1 accepts any `1.x.x` course. Courses with a different major version (e.g. `2.0.0`) are rejected cleanly with an explicit compatibility message.
- **Forward compatibility**: Optional additive properties are allowed (`additionalProperties: true`) so newer minor revisions never break older clients.
- **Stable `courseId` updates**:
  - `courseId` MUST match `^[a-z0-9][a-z0-9_-]{2,63}$` (e.g., `toeic-business-01`).
  - Re-importing or updating a course with the same `courseId` preserves the user's favorite flag, global vocabulary SRS history, quiz attempt history, and scene progress for matching `scene.id` and `segment.id`.
  - Keep `targetWord.id`, `scene.id`, `segment.id`, and `quiz.id` stable across course revisions.

---

## 2. Top-Level Course Fields

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `schemaVersion` | `string` | **Yes** | SemVer string, e.g. `"1.0.0"`. |
| `courseId` | `string` | **Yes** | Stable slug (`^[a-z0-9][a-z0-9_-]{2,63}$`). |
| `title` | `string` | **Yes** | English course title. |
| `titleZh` | `string` | **Yes** | Chinese course title. |
| `description` | `string` | **Yes** | Course summary (English or bilingual). |
| `descriptionZh` | `string` | Optional | Chinese summary. |
| `createdAt` | `string` (ISO 8601) | **Yes** | Creation timestamp (`YYYY-MM-DDTHH:mm:ssZ`). |
| `updatedAt` | `string` (ISO 8601) | **Yes** | Last update timestamp. |
| `difficulty` | `Difficulty` | **Yes** | `{ label, labelZh?, cefr?, toeicRange?, level (1-5) }`. |
| `estimatedDurationSeconds` | `integer` (>= 60) | **Yes** | Estimated total study duration in seconds. |
| `coverImage` | `ImageAsset \| null` | Optional | Cover illustration. Missing or optional cover never blocks opening the course. |
| `targetWords` | `TargetWord[]` | **Yes** | Target vocabulary list (1–300 items; default ~50). |
| `scenes` | `Scene[]` | **Yes** | Ordered learning scenes (default 7; recommended >= 1 TOEIC scene). |
| `metadata` | `object` | **Yes** | `{ author?, generator?, languagePair?, tags?, courseRevision?, declaredCoverageRate?, license? }`. |

---

## 3. Asset Paths, Formats & Security Rules

### Supported `ImageAsset` formats
Either a plain string or an object:
```json
{
  "src": "images/scene-01-cover.webp",
  "alt": "Harbor container cranes at dusk",
  "altZh": "黄昏时的港口集装箱起重机",
  "caption": "Automated container routing terminal",
  "isPlaceholder": false
}
```
- **Local relative path (recommended)**: `images/<filename>.(webp|png|jpg|jpeg|svg|gif|avif)`
- **External URL**: `https://...` only (no `http://` except localhost dev)
- **Base64 Data URI**: `data:image/(png|jpeg|webp|gif|avif|svg+xml);base64,...`

### Supported `AudioAsset` formats
Either a plain string or `{ src, durationSeconds?, startSeconds?, endSeconds?, mimeType? }`:
- **Local relative path (recommended)**: `audio/<filename>.(mp3|ogg|wav|m4a|aac|webm)`
- When `audio` is `null` or omitted, VocabVerse AI automatically falls back to browser Web Speech API using speaker accent/gender hints (and `quiz.audioTextEn` for quiz audio prompts).

### Security Restrictions (Enforced at Import & CLI Validation)
- **No path traversal**: `..`, `.`, leading `/`, Windows drive letters (`C:\`), or null bytes are rejected.
- **No dangerous schemes**: `javascript:`, `vbscript:`, `file:`, `data:text/html`, `data:application/*` are rejected.
- **ZIP import limits**: Max 200 MB archive, max 350 MB uncompressed, max 1,000 entries, Zip-Slip raw entry name validation, and image/audio extension whitelist.
- **XSS safety**: All text fields are rendered as plain text (never unsanitized HTML).

---

## 4. `TargetWord` Specification

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `id` | `string` | **Yes** | Unique within course (e.g. `w-negotiate`). |
| `lemma` | `string` | **Yes** | Base dictionary form (e.g. `negotiate`). |
| `phonetic` | `string` | **Yes** | IPA phonetic transcription (e.g. `/nɪˈɡoʊ.ʃi.eɪt/`). |
| `partOfSpeech` | `string` | **Yes** | Primary part of speech (e.g. `v.`, `n.`, `adj.`). |
| `meanings` | `WordMeaning[]` | **Yes** | `[{ partOfSpeech?, zh, en?, contextHint? }]`. |
| `definitionEn` | `string` | **Yes** | Clear English learner definition. |
| `forms` | `string[]` | **Yes** | Explicit surface forms/inflections used across scenes (e.g. `["negotiate", "negotiated", "negotiation"]`). |
| `collocations` | `Collocation[]` | **Yes** | `[{ en, zh? }]`. |
| `image` | `ImageAsset \| null` | Optional | Visual memory cue used in Image-to-Word active recall. |
| `audio` | `AudioAsset \| null` | Optional | Word pronunciation clip. |
| `examples` | `WordExample[]` | Optional | Supplementary examples (note: not counted as scene coverage). |
| `tags` | `string[]` | Optional | Topic or exam tags. |

---

## 5. `Scene` Specification (Dynamic Categories!)

- `type` is an **unrestricted dynamic string** chosen freely by the content generator (e.g., `"tech-podcast"`, `"harbor-mystery"`, `"sci-fi-dispatch"`, `"business-negotiation"`, `"documentary"`, `"debate"`, `"travel-diary"`).
- Always provide `typeLabel` (English) and `typeLabelZh` (Chinese) so the UI renders clean dynamic badges.
- **TOEIC Scene Detection**: Set `"isToeicExam": true` and `"type": "toeic-mock-exam"`, plus optional `toeicConfig`:
  ```json
  "toeicConfig": {
    "timeLimitMinutes": 20,
    "listeningPlayLimit": 1,
    "partsIncluded": [1, 2, 3, 4, 5, 6, 7],
    "instructionsEn": "...",
    "instructionsZh": "..."
  }
  ```

### `speakers[]`
```json
{
  "id": "maya",
  "name": "Maya Chen",
  "nameZh": "玛雅",
  "role": "Podcast Host",
  "accent": "en-US",
  "gender": "female",
  "rate": 1.0,
  "pitch": 1.0
}
```
Supported accents: `"en-US"`, `"en-GB"`, `"en-AU"`. Supported genders: `"male"`, `"female"`, `"neutral"`.

### `segments[]`
Required: `id`, `textEn`, `textZh`, `durationSeconds`, `targetWordIds`.
Optional: `paragraphIndex` (0-based integer for paragraph navigation, paragraph looping, and grouped illustrations in Free Reader), `speakerId`, `image`, `audio`, `optionalWordAnnotations`, `passageId`.

### `passages[]` (Reading & Shared Listening Protocol)
Supports all TOEIC & general document formats via `format`:
- `"article"`, `"email"`, `"advertisement"`, `"table"`, `"notice"`, `"chat"`, `"memo"`, `"form"`, `"listening-script"`, `"other"`.
- **Multi-passage TOEIC Part 7**: Assign shared `groupId` on related passages and reference all of them via `quiz.passageIds: ["p1", "p2", "p3"]`.
- **Multi-speaker TOEIC Part 3/4 Listening**: Set `format: "listening-script"` and list the corresponding dialogue segment IDs in `passage.segmentIds`. In Formal Exam Mode, VocabVerse AI hides the transcript text and plays each segment sequentially using each speaker's accent and voice!

### `quizzes[]`
Supported `type` values:
`single-choice`, `multiple-choice`, `true-false`, `fill-in-blank`, `word-meaning-match`, `image-to-word`, `audio-to-word`, `reading-comprehension`, `listening-comprehension`, `en-to-zh`, `zh-to-en`, `free-sentence`.

- For TOEIC items, set `toeicPart` to `1`..`7` and optional `maxAudioPlaysInExam` (default `1`).
- For audio questions without bundled MP3 files, ALWAYS provide `audioTextEn` for Web Speech API fallback.
- For open-ended questions (`free-sentence`, or open-ended `en-to-zh` / `zh-to-en` without `options`), set `correctAnswer: null` and provide `referenceAnswer`, `referenceAnswerZh`, and `evaluationChecklist` so the learner uses honest self-evaluation.
