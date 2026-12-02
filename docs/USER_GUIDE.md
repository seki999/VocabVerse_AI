# VocabVerse AI — User Guide

## 1. Getting Started
1. Open VocabVerse AI. The built-in **Demo Course** (`Global Operations & Strategic Leadership` — 12 target words × 7 scenarios including a full TOEIC Part 1–7 mock exam) loads automatically.
2. Click **Continue Learning / Start Demo Course** on the Home Dashboard, or open **Courses** to explore, search, favorite, import, or export courses.

---

## 2. Importing & Updating Courses
Go to **Courses** (`/courses`):
- **Single JSON**: Click **Import JSON / ZIP** or drag-and-drop a `.json` course file.
- **ZIP Course Package**: Import a `.zip` containing `course.json`, `images/`, and `audio/` — media assets are stored locally in IndexedDB for immediate offline playback.
- **Batch Import**: Select or drop multiple `.json` and/or `.zip` files simultaneously.
- **Updating an Existing Course**: Re-importing a course with the same `courseId` updates its content while preserving your favorite status, global vocabulary mastery, and compatible progress records.
- **Exporting**: Click the JSON icon to download `course.json`, or the ZIP icon to export a portable self-contained course package.

---

## 3. Immersive Course Player Shortcuts
Inside any scene's **Play** mode:

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `←` / `→` | Previous / Next sentence |
| `Shift + ←` / `Shift + →` | Previous / Next paragraph |
| `L` | Cycle loop mode (Continuous → Line → Paragraph → Scene → Course) |
| `S` | Cycle subtitles (Bilingual → EN Only → ZH Only → Hidden) |
| `B` | Bookmark current sentence |
| `F` | Toggle fullscreen stage |

- Click any **highlighted target word** in subtitles or transcript to pause and inspect its IPA phonetic, contextual Chinese meaning, English definition, collocations, cross-scene examples, and mastery status.
- Click any **illustration** to zoom/open full-screen lightbox.

---

## 4. Free Reading Mode
Switch to **Read** from any scene:
- Toggle **Dual Column** (side-by-side EN/ZH) or **Single Column** reading.
- Toggle Chinese translation or target-word highlighting on/off.
- Click the speaker button on any line to listen, or click **Save Sentence** to bookmark it into your Saved Sentences list.

---

## 5. TOEIC Mock Exam & General Scene Quizzes
- **TOEIC Study Mode**: Replay audio freely, toggle transcripts and Chinese translations, filter by TOEIC Part 1–7, and check answers question-by-question.
- **TOEIC Formal Exam Mode**: Hides transcripts, translations, and answers; enforces listening play count limits; runs a countdown timer; grades all items upon submission with detailed bilingual explanations and per-part breakdown.
  - *Note*: Accuracy reflects self-practice mock performance and is **not** an official ETS TOEIC scaled score.
- **General Quizzes**: Supports 12 question types including open-ended `free-sentence` writing with honest reference-answer self-evaluation. After submission, click **Review Wrong Only** to drill only missed items.

---

## 6. Global Vocabulary Bank & Spaced Repetition (SRS)
Open **Vocabulary & SRS** (`/vocabulary`):
- **Word Bank**: Track every word encountered across all courses, with exposure counts, active recall counts, quiz accuracy, and next review date. Merely watching a scene moves a word from *Unlearned* to *Learning* — *Mastered* status requires accurate active recall/quiz performance.
- **7 Active Recall Modes**: Image → Word, ZH → EN, EN → ZH, Audio → Word, Spelling, Cloze Blank, and Context Choice.
- Customize SRS review intervals (default `1, 2, 4, 7, 14, 30` days) in **Settings**.

---

## 7. Generating New Courses with External AI
Open **Prompt Studio** (`/prompt-generator`):
1. Paste ~50 target words (optionally click **Add Unmastered Words** to weave in words from your global bank).
2. Configure scene count, difficulty, image strategy, and audio/quiz preferences.
3. Click **Copy Prompt** or **Download .md** and send it to Codex, ChatGPT, or Gemini.

---

## 8. Offline Study & Data Backup
Open **Settings & Backup** (`/settings`):
- Click **Export Backup JSON** regularly to save your vocabulary mastery, SRS schedule, progress, quiz attempts, and saved sentences.
- Click **Restore Backup JSON** on any browser or device to restore your learning history.
- Click **Cache All Courses Offline** to pre-store course assets in PWA Cache Storage. Note that offline Web Speech API voices depend on the voices locally installed on your OS.
