import { expect, test } from '@playwright/test'

test.describe('VocabVerse AI End-to-End Flows', () => {
  test('loads dashboard with preset demo course, navigates scenes, coverage matrix, player, and word inspector', async ({
    page
  }) => {
    await page.goto('/')

    // Dashboard hero & demo course auto-loaded from public/courses/index.json
    await expect(page.getByText('VocabVerse AI').first()).toBeVisible()
    const courseCardHeading = page.getByRole('heading', { name: '全球运营与战略协作实战（示例课程）' })
    await expect(courseCardHeading).toBeVisible({ timeout: 10000 })

    // Navigate into demo course detail
    await courseCardHeading.click()
    await expect(page).toHaveURL(/#\/courses\/demo-course/)

    // Verify dynamic scenes render (including TOEIC & diverse AI-chosen genres)
    await expect(page.getByText('海港电网重启：智慧港口背后的运营革命')).toBeVisible()
    await expect(page.getByText('TOEIC 听力与阅读全题型模拟实战（Part 1–7）')).toBeVisible()

    // Open Coverage Matrix tab and verify 100% verified coverage
    await page.getByRole('button', { name: /词汇覆盖率矩阵/ }).click()
    await expect(page.getByText('100%').first()).toBeVisible()
    await expect(page.getByText('84 / 84')).toBeVisible()

    // Click a matrix cell for 'negotiate' and jump into Player
    await page.getByTitle('negotiate in The Harbor Grid Reboot').click()
    await expect(page.getByText('跳到播放器')).toBeVisible()
    await page.getByRole('button', { name: /跳到播放器/ }).click()

    await expect(page).toHaveURL(/#\/courses\/demo-course\/scenes\/scene-01-podcast\/play/)

    // Verify player controls, subtitle toggle, and clickable target word -> Word Inspector Modal
    await expect(page.getByText(/Welcome back to Signal & Scale|What impressed me most/).first()).toBeVisible()

    // Click a highlighted target word button inside subtitles
    await page.locator('button', { hasText: /negotiate|scrutinize|streamline/i }).first().click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.getByText(/英文解释|English Definition/)).toBeVisible()
    await page.getByRole('button', { name: /加入复习列表|已在复习列表/ }).click()
    await page.getByRole('button', { name: 'Close word details' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()

    // Toggle subtitle mode to hidden and back to bilingual
    await page.getByRole('button', { name: '隐藏字幕' }).click()
    await expect(page.getByText('字幕已隐藏（盲听模式）')).toBeVisible()
    await page.getByRole('button', { name: '中英双语' }).click()
  })

  test('verifies Free Reading mode, General Quiz self-evaluation, and TOEIC Study & Exam modes', async ({
    page
  }) => {
    // 1. Free Reading Mode
    await page.goto('/#/courses/demo-course/scenes/scene-01-podcast/read')
    await expect(page.getByText('The Harbor Grid Reboot')).toBeVisible({ timeout: 10000 })
    await page.getByRole('button', { name: /单栏阅读|双栏对照/ }).click()
    await page.getByRole('button', { name: /收藏例句/ }).first().click()

    // 2. General Quiz with objective + honest self-evaluation open-ended question
    await page.goto('/#/courses/demo-course/scenes/scene-01-podcast/quiz')
    await expect(page.getByText('Why did Northbay Harbor allocate twelve million dollars')).toBeVisible()
    await page.getByRole('button', { name: /To make the harbor power grid more resilient/ }).click()
    await page.locator('input[type="text"]').fill('incentive')
    await page.getByRole('button', { name: /错误 \(False\)/ }).click()
    await page.locator('textarea').fill('It is feasible to streamline our delivery schedule.')
    await expect(page.getByText(/自我评价（开放题不做虚假自动打分）/)).toBeVisible()
    await page.getByRole('button', { name: '表达准确' }).click()
    await page.getByRole('button', { name: '提交全部答案' }).click()
    await expect(page.getByText('100%').first()).toBeVisible()

    // 3. TOEIC Mock Exam Scene (Study Mode + Formal Exam Mode)
    await page.goto('/#/courses/demo-course/scenes/scene-07-toeic/quiz')
    await expect(page.getByText(/不等同于官方 ETS TOEIC 换算分数/)).toBeVisible()
    await expect(page.getByText('Part 1：图片描述').first()).toBeVisible()

    // Switch to Formal Exam Mode, start exam, verify timer and submit
    await page.getByRole('button', { name: /正式考试模式/ }).click()
    await page.getByRole('button', { name: '开始正式模拟' }).first().click()
    await expect(page.getByText(/剩余时间/)).toBeVisible()
    await page.getByRole('button', { name: '交卷评分' }).first().click()
    await expect(page.getByText(/模拟考试成绩报告/)).toBeVisible()
  })

  test('verifies Vocabulary SRS review, Prompt Studio, and Settings language/theme toggles', async ({
    page
  }) => {
    // 1. Vocabulary & Active Recall
    await page.goto('/#/vocabulary')
    await expect(page.getByText('negotiate').first()).toBeVisible({ timeout: 10000 })
    await page.getByRole('button', { name: /主动回忆复习/ }).click()
    await expect(page.getByRole('button', { name: /显示答案与例句/ })).toBeVisible()
    await page.getByRole('button', { name: /显示答案与例句/ }).click()
    await page.getByRole('button', { name: /记住了/ }).click()

    // 2. Prompt Studio
    await page.goto('/#/prompt-generator')
    await expect(page.getByText(/VocabVerse AI — Course Generation Prompt/)).toBeVisible()
    await expect(page.getByText(/src\/schemas\/course\.schema\.json/)).toBeVisible()

    // 3. Settings & EN/ZH + Theme Switch
    await page.goto('/#/settings')
    await expect(page.getByText('设置、离线缓存与数据备份')).toBeVisible()
    await expect(page.getByLabel('主题模式')).toHaveValue('system')
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(page.locator('html')).toHaveClass(/\bdark\b/)
    await page.getByRole('button', { name: 'Switch to light mode' }).click()
    await expect(page.getByLabel('主题模式')).toHaveValue('light')
    await expect(page.locator('html')).not.toHaveClass(/\bdark\b/)
    await page.getByRole('button', { name: 'Switch to English' }).click()
    await expect(page.getByText('Settings, Offline Cache & Backup')).toBeVisible()
  })

  test('verifies Course Manager search, favorite toggle, and JSON course import', async ({ page }) => {
    await page.goto('/#/courses')
    await expect(page.getByText('全球运营与战略协作实战（示例课程）')).toBeVisible({ timeout: 10000 })

    // Verify cover image loaded cleanly
    const coverImg = page.locator('img[alt*="Global Operations"]').first()
    await expect(coverImg).toBeVisible()
    const naturalWidth = await coverImg.evaluate((el: HTMLImageElement) => el.naturalWidth)
    expect(naturalWidth).toBeGreaterThan(0)

    // Favorite toggle
    const demoCard = page.locator('article').filter({
      hasText: '全球运营与战略协作实战（示例课程）'
    })
    await demoCard.getByRole('button', { name: 'Add favorite' }).click()
    await page.getByRole('button', { name: '仅看收藏' }).click()
    await expect(page.getByText('全球运营与战略协作实战（示例课程）')).toBeVisible()

    // Import demo-course JSON file via file input to verify import/update flow
    const fileInput = page.locator('input[type="file"]')
    await fileInput.setInputFiles('public/courses/demo-course/course.json')
    await expect(page.getByText(/已更新并保留学习记录|Updated preserving progress/)).toBeVisible({ timeout: 10000 })
  })
})
