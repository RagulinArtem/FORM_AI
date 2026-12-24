import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  addFeedback,
  addKnowledgeContribution,
  applyRecommendation,
  exercises,
  getBootstrap,
  getPlan,
  getProfiles,
  getRecentWorkouts,
  getOperationalMetrics,
  listFeedback,
  listKnowledgeContributions,
  moderateKnowledgeContribution,
  replacePlan,
  resetDemoData,
  saveRecommendation,
  saveWorkout,
  sources,
  updateProfile,
} from './db.js'
import { generateRecommendation } from './coach.js'
import { buildPersonalPlan } from './planBuilder.js'
import { answerTechniqueQuestion } from './technique.js'

const app = express()
const port = Number(process.env.PORT || 8787)
const dirname = path.dirname(fileURLToPath(import.meta.url))
app.disable('x-powered-by')
app.use(express.json({ limit: '500kb' }))

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', ai: Boolean(process.env.AI_GATEWAY_URL || process.env.OPENROUTER_API_KEY), timestamp: new Date().toISOString() })
})

app.use('/api', (request, _response, next) => {
  const requested = String(request.headers['x-profile-id'] || 'artem')
  request.profileId = getProfiles().some((profile) => profile.id === requested) ? requested : 'artem'
  next()
})

app.get('/api/bootstrap', (request, response) => response.json(getBootstrap(request.profileId)))
app.get('/api/exercises', (_request, response) => response.json({ exercises, sources }))
app.put('/api/profile', (request, response) => {
  updateProfile(request.profileId, request.body)
  response.json(getBootstrap(request.profileId))
})
app.post('/api/profile/reset', (request, response) => {
  if (request.body?.confirm !== true) return response.status(400).json({ error: 'Подтвердите восстановление демо-данных' })
  resetDemoData(request.profileId)
  return response.json(getBootstrap(request.profileId))
})
app.post('/api/workouts', (request, response) => {
  saveWorkout(request.profileId, request.body)
  response.status(201).json(getBootstrap(request.profileId))
})
app.post('/api/coach/analyze', async (request, response) => {
  const bootstrap = getBootstrap(request.profileId)
  const recommendation = await generateRecommendation(getPlan(request.profileId), getRecentWorkouts(request.profileId), bootstrap.profile)
  response.status(201).json(saveRecommendation(request.profileId, recommendation))
})
app.post('/api/plan/generate', (request, response) => {
  const bootstrap = getBootstrap(request.profileId)
  const generated = buildPersonalPlan(bootstrap.profile, bootstrap.plan)
  replacePlan(request.profileId, generated)
  response.json({ ...getBootstrap(request.profileId), planRationale: generated.rationale })
})
app.post('/api/technique/ask', async (request, response) => {
  const question = String(request.body?.question || '').trim()
  if (question.length < 3) return response.status(400).json({ error: 'Сформулируйте вопрос о технике' })
  const answer = await answerTechniqueQuestion(question)
  response.json(answer)
})
app.post('/api/coach/apply/:id', (request, response) => {
  applyRecommendation(request.profileId, Number(request.params.id))
  response.json(getBootstrap(request.profileId))
})
app.get('/api/feedback', (request, response) => response.json({ feedback: listFeedback(request.profileId) }))
app.get('/api/metrics', (_request, response) => response.json(getOperationalMetrics()))
app.post('/api/feedback', (request, response) => response.status(201).json(addFeedback(request.profileId, request.body)))
app.get('/api/knowledge/contributions', (request, response) => response.json({ contributions: listKnowledgeContributions(request.profileId) }))
app.post('/api/knowledge/contributions', (request, response) => response.status(201).json(addKnowledgeContribution(request.profileId, request.body)))
app.put('/api/knowledge/contributions/:id', (request, response) => {
  moderateKnowledgeContribution(request.profileId, request.params.id, request.body)
  response.json({ contributions: listKnowledgeContributions(request.profileId) })
})

app.use('/api', (_request, response) => response.status(404).json({ error: 'API endpoint not found' }))

if (process.env.NODE_ENV === 'production') {
  const dist = path.resolve(dirname, '../dist')
  app.use(express.static(dist, { maxAge: '1h' }))
  app.use((request, response, next) => {
    if (request.method !== 'GET') return next()
    const index = path.join(dist, 'index.html')
    if (fs.existsSync(index)) return response.sendFile(index)
    return response.status(503).send('Build not found. Run npm run build.')
  })
}

app.use((error, _request, response, _next) => {
  console.error(error)
  response.status(error.status || 400).json({ error: error.message || 'Unexpected error' })
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Form AI listening on http://0.0.0.0:${port}`)
})
