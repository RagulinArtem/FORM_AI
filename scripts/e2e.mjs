import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const baseURL = process.env.TEST_BASE_URL || 'http://127.0.0.1:8787'
const executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const expectedAiMode = process.env.EXPECTED_AI_MODE || 'llm+rag'
const httpCredentials = process.env.TEST_USERNAME
  ? { username: process.env.TEST_USERNAME, password: process.env.TEST_PASSWORD || '' }
  : undefined
await fs.mkdir('test-results', { recursive: true })

const browser = await chromium.launch({ executablePath, headless: true })
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'reduce',
  locale: 'ru-RU',
  httpCredentials,
})
const page = await context.newPage()
const errors = []
const badResponses = []
const checks = []

page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`console: ${message.text()}`)
})
page.on('pageerror', (error) => errors.push(`page: ${error.message}`))
page.on('requestfailed', (request) => errors.push(`request: ${request.url()} — ${request.failure()?.errorText}`))
page.on('response', (response) => {
  if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`)
})

function check(name, condition = true) {
  if (!condition) throw new Error(`Check failed: ${name}`)
  checks.push(name)
}

async function open(path = '/') {
  await page.goto(`${baseURL}${path}`, { waitUntil: 'networkidle' })
  await page.locator('.page').waitFor()
}

async function assertNoOverflow(label) {
  const sizes = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }))
  check(`${label}: no horizontal overflow`, sizes.document <= sizes.viewport && sizes.body <= sizes.viewport)
}

try {
  await open('/')
  const initialBootstrap = await (await page.request.get(`${baseURL}/api/bootstrap`)).json()
  const expectedWorkouts = initialBootstrap.stats.totalWorkouts + 1
  await page.getByRole('heading', { name: 'Твоя следующая тренировка' }).waitFor()
  check('Today page loads')
  check('Motivation banner is visible', await page.locator('.motivation-banner').isVisible())
  await assertNoOverflow('Desktop Today')
  await page.screenshot({ path: 'test-results/desktop.png', fullPage: true, animations: 'disabled' })

  await page.getByRole('button', { name: 'Техника: Жим штанги лёжа' }).click()
  await page.getByRole('dialog').waitFor()
  check('Exercise technique modal opens', await page.getByRole('heading', { name: 'Частые ошибки' }).isVisible())
  await page.getByRole('button', { name: 'Закрыть' }).click()

  await page.getByRole('button', { name: /Начать/ }).click()
  await page.waitForTimeout(1100)
  check('Workout timer starts', (await page.locator('.timer-button').innerText()).includes('00:0'))
  await page.getByLabel('Жим штанги лёжа, подход 1: вес').fill('62.5')
  await page.getByLabel('Жим штанги лёжа, подход 1: повторения').fill('10')
  await page.getByLabel('Жим штанги лёжа, подход 1: RPE').fill('7')

  const setButtons = page.locator('.set-check')
  const setCount = await setButtons.count()
  check('Plan contains twelve sets', setCount === 12)
  for (let index = 0; index < setCount; index += 1) await setButtons.nth(index).click()
  check('All sets can be completed', await page.locator('.set-check[aria-pressed="true"]').count() === 12)

  await page.getByRole('button', { name: /Завершить тренировку/ }).click()
  const saveResponse = page.waitForResponse((response) => response.url().endsWith('/api/workouts') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Сохранить результаты' }).click()
  check('Workout API saves successfully', (await saveResponse).status() === 201)
  await page.getByRole('heading', { name: 'Тренировка завершена' }).waitFor()
  check('Workout completion is visible')

  await page.locator('.side-nav a[href="/progress"]').click()
  await page.getByRole('heading', { name: 'Прогресс без догадок' }).waitFor()
  check('Dashboard reflects saved workout', (await page.locator('.accent-stat > strong').innerText()).trim() === String(expectedWorkouts))
  check('Volume chart renders', await page.locator('.chart-wrap svg').isVisible())
  await page.screenshot({ path: 'test-results/progress.png', fullPage: true, animations: 'disabled' })

  await page.locator('.side-nav a[href="/coach"]').click()
  await page.getByRole('heading', { name: 'AI-тренер' }).waitFor()
  const analysisResponse = page.waitForResponse((response) => response.url().endsWith('/api/coach/analyze') && response.request().method() === 'POST', { timeout: 70000 })
  await page.getByRole('button', { name: 'Новый анализ' }).click()
  const aiResponse = await analysisResponse
  check('AI endpoint responds successfully', aiResponse.status() === 201)
  const aiBody = await aiResponse.json()
  const aiModeMatches = expectedAiMode === 'fallback'
    ? (aiBody.mode === 'rules' || aiBody.mode.startsWith('fallback:'))
    : aiBody.mode === expectedAiMode
  check(`Structured AI response (${expectedAiMode})`, aiModeMatches && aiBody.changes.length === 4)
  await page.locator('.ai-loading').waitFor({ state: 'hidden' })
  await page.locator('.recommendation-hero').waitFor()
  check('Citations are displayed', await page.locator('.citations-panel a').count() > 0)
  await page.screenshot({ path: 'test-results/coach.png', fullPage: true, animations: 'disabled' })

  const applyResponse = page.waitForResponse((response) => /\/api\/coach\/apply\/\d+$/.test(response.url()) && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Применить', exact: true }).click()
  check('Recommendation applies successfully', (await applyResponse).status() === 200)
  await page.getByRole('button', { name: 'Применено' }).waitFor()
  check('Applied state is visible')

  await page.getByLabel('Вопрос о технике упражнения').fill('Как делать румынскую тягу?')
  const techniqueResponse = page.waitForResponse((response) => response.url().endsWith('/api/technique/ask'), { timeout: 45000 })
  await page.getByRole('button', { name: 'Спросить' }).click()
  const techniqueResult = await techniqueResponse
  check('Technique endpoint responds', techniqueResult.status() === 200)
  const techniqueBody = await techniqueResult.json()
  check('Technique answer grounded in exercise cards', techniqueBody.exercises.includes('romanian-deadlift'))
  await page.locator('.technique-answer').waitFor()
  check('Technique answer is visible')

  await page.locator('.side-nav a[href="/profile"]').click()
  await page.getByRole('heading', { name: 'Профиль и данные' }).waitFor()
  const profileResponse = page.waitForResponse((response) => response.url().endsWith('/api/profile') && response.request().method() === 'PUT')
  await page.getByRole('button', { name: 'Сохранить профиль' }).click()
  check('Profile saves successfully', (await profileResponse).status() === 200)
  await page.getByRole('button', { name: 'Сохранено' }).waitFor()
  check('Profile saved state is visible')

  const planResponse = page.waitForResponse((response) => response.url().endsWith('/api/plan/generate') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Сгенерировать план' }).click()
  const planResult = await planResponse
  check('Personal plan generates', planResult.status() === 200)
  const planBody = await planResult.json()
  check('Plan rationale returned', Array.isArray(planBody.planRationale) && planBody.planRationale.length >= 3)
  check('Plan rationale is visible', await page.locator('.plan-rationale li').count() >= 3)

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    for (const route of ['/', '/progress', '/coach', '/profile']) {
      await open(route)
      await assertNoOverflow(`${width}px ${route}`)
      if ((width === 375 && route === '/') || (width === 768 && route === '/progress') || (width === 1440 && route === '/coach')) {
        const name = width === 375 ? 'mobile' : width === 768 ? 'tablet' : 'coach-wide'
        await page.screenshot({ path: `test-results/${name}.png`, fullPage: route === '/', animations: 'disabled' })
      }
    }
  }

  check('No console or request errors', errors.length === 0)
  check('No HTTP error responses', badResponses.length === 0)
  const summary = { ok: true, baseURL, checks, errors, badResponses, ai: { model: aiBody.model, mode: aiBody.mode, changes: aiBody.changes.length } }
  await fs.writeFile('test-results/e2e-summary.json', JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
} catch (error) {
  const summary = { ok: false, checks, errors, badResponses, failure: error.stack }
  await fs.writeFile('test-results/e2e-summary.json', JSON.stringify(summary, null, 2))
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
