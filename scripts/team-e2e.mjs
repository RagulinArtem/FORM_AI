import { chromium } from 'playwright-core'
import fs from 'node:fs/promises'

const baseURL = process.env.TEST_BASE_URL || 'http://127.0.0.1:7100'
const executablePath = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const httpCredentials = process.env.TEST_USERNAME ? { username: process.env.TEST_USERNAME, password: process.env.TEST_PASSWORD || '' } : undefined
await fs.mkdir('test-results', { recursive: true })
const browser = await chromium.launch({ executablePath, headless: true })
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce', locale: 'ru-RU', httpCredentials, acceptDownloads: true })
const page = await context.newPage()
const checks = []
const errors = []
const badResponses = []
page.on('console', (message) => { if (message.type() === 'error') errors.push(`console: ${message.text()}`) })
page.on('pageerror', (error) => errors.push(`page: ${error.message}`))
page.on('requestfailed', (request) => errors.push(`request: ${request.url()} — ${request.failure()?.errorText}`))
page.on('response', (response) => { if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`) })

function check(name, condition = true) {
  if (!condition) throw new Error(`Check failed: ${name}`)
  checks.push(name)
}
async function bootstrap(profileId) {
  const response = await page.request.get(`${baseURL}/api/bootstrap`, { headers: { 'X-Profile-Id': profileId } })
  check(`Bootstrap ${profileId}`, response.ok())
  return response.json()
}
async function open(path = '/') {
  await page.goto(`${baseURL}${path}`, { waitUntil: 'networkidle' })
  await page.locator('.page').waitFor()
}
async function switchProfile(profileId) {
  const responsePromise = page.waitForResponse((response) => response.url().endsWith('/api/bootstrap') && response.request().headers()['x-profile-id'] === profileId)
  await page.getByLabel('Выбрать демо-профиль').selectOption(profileId)
  check(`Switch ${profileId} response`, (await responsePromise).ok())
  await page.locator('.page').waitFor()
  check(`Switch ${profileId} visible`, await page.getByLabel('Выбрать демо-профиль').inputValue() === profileId)
}
async function noOverflow(label) {
  const size = await page.evaluate(() => ({ viewport: document.documentElement.clientWidth, document: document.documentElement.scrollWidth }))
  check(`${label}: no overflow`, size.document <= size.viewport)
}

try {
  await open('/')
  const artemBefore = await bootstrap('artem')
  const testerBefore = await bootstrap('teammate-2')
  check('Four demo profiles', artemBefore.profiles.length === 4)
  await switchProfile('teammate-2')

  const draftPlan = structuredClone(testerBefore.plan)
  draftPlan.exercises[0].sets[0].completed = true
  const saved = await page.request.post(`${baseURL}/api/workouts`, {
    headers: { 'X-Profile-Id': 'teammate-2' },
    data: { duration: 15, exercises: draftPlan.exercises },
  })
  check('Tester workout saved', saved.status() === 201)
  check('Tester history increments', (await bootstrap('teammate-2')).stats.totalWorkouts === testerBefore.stats.totalWorkouts + 1)
  check('Artem history stays isolated', (await bootstrap('artem')).stats.totalWorkouts === artemBefore.stats.totalWorkouts)

  await open('/team')
  const comment = `E2E: мобильный сценарий и журнал ${Date.now()}`
  await page.getByLabel('Что проверено и что произошло').fill(comment)
  const feedbackResponse = page.waitForResponse((response) => response.url().endsWith('/api/feedback') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Сохранить результат' }).click()
  check('Feedback API saves', (await feedbackResponse).status() === 201)
  await page.locator('.feedback-item').getByText(comment, { exact: true }).waitFor()
  check('Feedback visible to author')
  await page.screenshot({ path: 'test-results/team-feedback.png', fullPage: true, animations: 'disabled' })

  await page.getByRole('tab', { name: 'Материалы для RAG' }).click()
  const title = `E2E: стабильная прогрессия ${Date.now()}`
  await page.getByLabel('Название карточки').fill(title)
  await page.getByLabel('Собственная формулировка вывода').fill('После стабильного выполнения заданного объёма рассмотреть небольшую прогрессию без одновременного роста всех параметров.')
  await page.getByLabel('Полное название источника').fill('Progression Models in Resistance Training for Healthy Adults')
  await page.getByLabel('DOI / PMID / URL источника').fill('https://pubmed.ncbi.nlm.nih.gov/19204579/')
  await page.getByLabel('Идентификатор источника').fill('PMID: 19204579')
  await page.getByLabel('Точный локатор').fill('Position Stand, раздел Progression Models; вывод сверен с исходной карточкой ACSM 2009.')
  const contributionResponse = page.waitForResponse((response) => response.url().endsWith('/api/knowledge/contributions') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Отправить на проверку' }).click()
  const contributionHttp = await contributionResponse
  check('Contribution API saves draft', contributionHttp.status() === 201)
  const contribution = await contributionHttp.json()
  check('Draft is not active knowledge', (await bootstrap('artem')).knowledge.contributions === artemBefore.knowledge.contributions)

  await switchProfile('artem')
  await page.getByRole('tab', { name: 'Материалы для RAG' }).click()
  const card = page.locator('.contribution-item').filter({ hasText: title })
  await card.waitFor()
  const reviewedResponse = page.waitForResponse((response) => response.url().includes(`/api/knowledge/contributions/${contribution.id}`) && response.request().method() === 'PUT')
  await card.getByRole('button', { name: 'Источник проверен' }).click()
  check('Review step saves', (await reviewedResponse).ok())
  const approvedResponse = page.waitForResponse((response) => response.url().includes(`/api/knowledge/contributions/${contribution.id}`) && response.request().method() === 'PUT')
  await card.getByRole('button', { name: 'Одобрить в RAG' }).click()
  check('Approval step saves', (await approvedResponse).ok())
  await card.getByText('В retrieval', { exact: true }).waitFor()
  const artemApproved = await bootstrap('artem')
  check('Approved contribution changes knowledge version', artemApproved.knowledge.contributions === artemBefore.knowledge.contributions + 1 && artemApproved.knowledge.version !== artemBefore.knowledge.version)
  await page.screenshot({ path: 'test-results/team-knowledge.png', fullPage: true, animations: 'disabled' })

  const aiResponse = await page.request.post(`${baseURL}/api/coach/analyze`, { headers: { 'X-Profile-Id': 'artem' }, data: {} })
  check('AI analysis with team card responds', aiResponse.status() === 201)
  const ai = await aiResponse.json()
  check('Approved card enters retrieval trace', ai.trace.retrievedIds.includes(`team-${contribution.id}`))
  check('Approved source enters citations', ai.citations.some((source) => source.id === `team-source-${contribution.id}`))
  await open('/coach')
  await page.getByText('Трассировка AI-запроса').click()
  check('Trace shows latency and token counters', await page.locator('.trace-grid').isVisible())
  check('Trace shows team retrieval id', await page.locator('.trace-ids').getByText(`team-${contribution.id}`, { exact: true }).isVisible())

  await open('/team')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'CSV' }).click()
  const download = await downloadPromise
  check('Moderator exports feedback CSV', download.suggestedFilename().endsWith('.csv'))

  const metricsDownloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Экспорт метрик' }).click()
  const metricsDownload = await metricsDownloadPromise
  check('Moderator exports metrics snapshot', metricsDownload.suggestedFilename().startsWith('form-ai-metrics-') && metricsDownload.suggestedFilename().endsWith('.csv'))

  const rejected = await page.request.put(`${baseURL}/api/knowledge/contributions/${contribution.id}`, { headers: { 'X-Profile-Id': 'artem' }, data: { status: 'rejected', reviewNote: 'E2E cleanup: проверка завершена' } })
  check('E2E contribution withdrawn after test', rejected.ok())
  check('Knowledge count restored', (await bootstrap('artem')).knowledge.contributions === artemBefore.knowledge.contributions)

  await switchProfile('teammate-2')
  await open('/profile')
  await page.getByRole('button', { name: 'Восстановить демо-тренировки' }).click()
  await page.getByRole('dialog').waitFor()
  const resetResponse = page.waitForResponse((response) => response.url().endsWith('/api/profile/reset') && response.request().method() === 'POST')
  await page.getByRole('button', { name: 'Да, восстановить демо-данные' }).click()
  check('Demo reset succeeds', (await resetResponse).ok())
  check('Demo reset restores six workouts', (await bootstrap('teammate-2')).stats.totalWorkouts === 6)
  check('Other profile still isolated', (await bootstrap('artem')).stats.totalWorkouts >= artemBefore.stats.totalWorkouts)

  for (const width of [375, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await open('/team')
    await noOverflow(`${width}px team feedback`)
    if (width === 375) {
      check('Five-item mobile navigation', await page.locator('.bottom-nav a').count() === 5)
      await page.screenshot({ path: 'test-results/mobile-team.png', fullPage: true, animations: 'disabled' })
    }
    await page.getByRole('tab', { name: 'Материалы для RAG' }).click()
    await noOverflow(`${width}px team knowledge`)
  }

  check('No console errors', errors.length === 0)
  check('No HTTP errors', badResponses.length === 0)
  const summary = { ok: true, baseURL, checks, errors, badResponses, ai: { mode: ai.mode, retrievedTeamCard: true } }
  await fs.writeFile('test-results/team-e2e-summary.json', JSON.stringify(summary, null, 2))
  console.log(JSON.stringify(summary, null, 2))
} catch (error) {
  const summary = { ok: false, checks, errors, badResponses, failure: error.stack }
  await fs.writeFile('test-results/team-e2e-summary.json', JSON.stringify(summary, null, 2))
  console.error(error)
  process.exitCode = 1
} finally {
  await browser.close()
}
