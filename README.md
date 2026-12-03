# VocabVerse AI — 多场景沉浸式英语学习平台

VocabVerse AI 是一个 **Local-First、纯前端静态可部署、程序与课程内容完全解耦** 的现代化多场景英语词汇学习平台。

用户每次准备约 50 个目标英语单词，交由外部 AI（如 Codex、ChatGPT、Gemini）按照正式 JSON Schema 生成包含多个不同场景（默认 7 个，必含至少 1 个 TOEIC 全题型模拟考试）的课程包，导入网站后通过 **沉浸播放、图片联想、多角色语音、自由阅读、TOEIC 模拟考试、词汇覆盖率校验、全局词库与间隔主动回忆（SRS）** 形成长期记忆。

---

## 核心特性

- **首页 Dashboard**：累计学习词数、已完成课程、已掌握/未掌握词数、今日待复习、累计学习时间、TOEIC 模拟正确率（明确区分非官方换算分）、12 周学习热力日历、连续学习天数与「继续上次学习」一键续学。
- **课程管理与导入导出**：支持单文件 JSON、完整 ZIP 课程包（含 `course.json`、`images/`、`audio/`）及多文件批量导入；自动加载 `public/courses/index.json` 预置课程；搜索、收藏、排序、删除、JSON/ZIP 导出；同 `courseId` 更新保留学习记录并检查 Schema 版本兼容性。
- **动态多场景学习**：非 TOEIC 场景类型完全由课程数据动态驱动（播客、悬疑剧、商务谈判、科幻通讯、纪录片、面试等），绝不写死固定分类。
- **沉浸式课程播放器**：
  - 播放/暂停、上一句/下一句、上一段/下一段、上一场景/下一场景、进度条点击跳转、自动连续播放、5 种循环模式（关闭/单句/段落/场景/全课）、0.5x–2.0x 变速、音量调节、位置自动保存、全屏与键盘快捷键。
  - 双语/仅英/仅中/盲听字幕、中英文独立开关、字幕字号调整、自动滚动、目标词点击查词。
  - 段落同步配图、点击放大与全屏灯箱、图片缺失优雅占位。
  - 双层语音引擎：优先课程包音频文件，自动降级为 Web Speech API（支持 en-US / en-GB / en-AU、多角色男女声、仅英、仅中文或英后播中、严格防重叠播放、浏览器不支持时诚实提示）。
- **自由阅读模式**：单栏/双栏双语对照、段落配图、高亮目标词点击弹出词卡（原型、当前词形、音标、词性、中英文释义、搭配、本场景与跨场景例句、发音与掌握度）、点击朗读、收藏例句、阅读进度自动保存。
- **TOEIC 模拟考试系统（Part 1–7）**：支持图片题、应答、多角色对话、独白、单句填空、短文填空及多篇关联阅读（邮件/广告/表格/通知/聊天记录）；完整区分 **学习模式** 与 **正式考试模式**（隐藏字幕翻译与答案、听力播放次数限制、倒计时交卷评分）。
- **通用测验系统（12 种题型）**：单选、多选、判断、填空、词义辨析、看图选词、听音选词、阅读、听力、英译中、中译英、自由造句（开放题提供参考答案、自检清单与诚实自评，不做虚假字符串评分）；支持错题重练。
- **Vocabulary Coverage Engine（词汇覆盖率引擎）**：独立扫描实际正文与题目内容（区分真实正文与仅解析出现），支持显式词形映射与常规词形变化，提供交互式 N×M 覆盖率矩阵，点击单元格可预览例句并直达原文。
- **全局词库与间隔重复（SRS）**：跨课程聚合词条，支持 7 种主动回忆模式（看图、看中、看英、听音、拼写、例句填空、语境选择）及可自定义间隔周期（默认 1/2/4/7/14/30 天）。
- **课程生成提示词助手**：输入目标词及参数，一键生成/下载符合 Schema 规范的外部 AI 提示词，不保存任何 API Key。
- **PWA 离线学习与数据备份**：IndexedDB 本地持久化、离线缓存课程资源、学习记录 JSON 一键导出备份与恢复。

---

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 启动开发服务器
npm run dev

# 3. 校验预置课程并重建课程索引
npm run validate:courses
npm run build:course-index

# 4. TypeScript 类型检查
npm run typecheck

# 5. 运行单元测试 (Vitest)
npm run test:unit

# 6. 运行端到端测试 (Playwright)
npm run test:e2e

# 7. 生产构建（输出到 dist/，可直接部署到 GitHub Pages）
npm run build
```

---

## 持续添加新课程（面向 Codex / 外部 AI）

本仓库已为后续持续生成和添加新课程准备好完整接口与文档：

1. **正式 JSON Schema**：[`src/schemas/course.schema.json`](src/schemas/course.schema.json)
2. **Schema 字段规范说明**：[`docs/COURSE_SCHEMA.md`](docs/COURSE_SCHEMA.md)
3. **新课程制作与注册指南（供 Codex 阅读）**：[`docs/CONTENT_GENERATION_GUIDE.md`](docs/CONTENT_GENERATION_GUIDE.md)
4. **可直接复制的 AI 提示词模板**：[`docs/CONTENT_GENERATION_PROMPT.md`](docs/CONTENT_GENERATION_PROMPT.md)
5. **系统架构文档**：[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
6. **用户使用指南**：[`docs/USER_GUIDE.md`](docs/USER_GUIDE.md)

新课程的每个场景至少配 **25 张不同的图**，包括 1 张封面和至少 24 张与具体字幕对应的背景图。每条多词字幕都要指定一张相关图片，单词式短答可以省略。连续几句围绕同一物件时可以沿用该画面，重复引用只计为一张。优先补充道具、材质、动作和环境特写。大屏配图优先采用原生 4K、16:9 WebP，并逐张检查全屏清晰度。正文优先用常见英语表达，字幕每条一到两个句子。场景可选新闻报道、工作汇报等形式，并把学员正在学的云计算内容融入情节。

添加新课程后，运行：
```bash
npm run validate:course -- public/courses/<your-course-id>/course.json
npm run build:course-index
```
即可自动完成 Schema 校验、词汇覆盖率核验并注册到 `public/courses/index.json`。

---

## 部署到 GitHub Pages

本项目默认使用相对路径 `base: './'`（亦可通过环境变量 `VITE_BASE_URL=/your-repo/` 自定义）以及 Hash 路由，可直接将 `npm run build` 生成的 `dist/` 目录部署至 GitHub Pages、Cloudflare Pages、Netlify 或任意静态文件服务器。

---

## 当前完成状态与已知边界

- **已完成**：全部核心页面、沉浸式播放器、自由阅读、TOEIC Part 1–7 学习/考试双模式、12 题型通用测验、Vocabulary Coverage Engine、全局词库 + 7 模式 SRS 主动回忆、Prompt 助手、JSON/ZIP 导入导出与安全校验、学习记录备份/恢复、PWA 与离线资源缓存、示例课程（12 词 × 7 场景，100% 实测覆盖率）、CLI 校验与索引脚本、全套文档、单元测试与 E2E 测试。
- **明确边界**：
  - 浏览器 Web Speech API 离线发音能力取决于用户设备操作系统已安装的本地语音包；无本地语音包时建议导入包含预生成 MP3/OGG 音频的 ZIP 课程包。
  - 开放式造句/自由翻译题在无外部 LLM 后端时采用参考答案 + 评估清单 + 诚实自我评价，并已在 `src/services/adapters/index.ts` 中预留 LLM 评分、FastAPI 云同步与外部 TTS 扩展接口。
  - 示例课程使用明确标记为示意图的本地 SVG 视觉图（`isPlaceholder: true`），后续新课程可随时放入真实配图（`.webp`/`.png`/`.jpg`）与真实音频（`.mp3`/`.ogg`）。
