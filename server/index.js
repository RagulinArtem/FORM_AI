import 'dotenv/config'
import express from 'express'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  applyRecommendation,
  exercises,
  getBootstrap,
  getPlan,
  getRecentWorkouts,
  saveRecommendation,
  saveWorkout,
  sources,
  updateProfile,
} from './db.js'
import { generateRecommendation } from './coach.js'

const app = express()
const port = Number(process.env.PORT || 8787)
const dirname = path.dirname(fileURLToPath(import.meta.url))
app.disable('x-powered-by')
app.use(express.json({ limit: '500kb' }))

app.get('/api/health', (_request, response) => {
  response.json({ status: 'ok', ai: Boolean(process.env.AI_GATEWAY_URL || process.env.OPENROUTER_API_KEY), timestamp: new Date().toISOString() })
})
app.get('/api/bootstrap', (_request, response) => response.json(getBootstrap()))
app.get('/api/exercises', (_request, response) => response.json({ exercises, sources }))
app.put('/api/profile', (request, response) => {
  updateProfile(request.body)
  response.json(getBootstrap())
})
app.post('/api/workouts', (request, response) => {
  saveWorkout(request.body)
  response.status(201).json(getBootstrap())
})
app.post('/api/coach/analyze', async (_request, response) => {
  const recommendation = await generateRecommendation(getPlan(), getRecentWorkouts())
  response.status(201).json(saveRecommendation(recommendation))
})
app.post('/api/coach/apply/:id', (request, response) => {
  applyRecommendation(Number(request.params.id))
  response.json(getBootstrap())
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
  response.status(400).json({ error: error.message || 'Unexpected error' })
})

app.listen(port, '0.0.0.0', () => {
  console.log(`Form AI listening on http://0.0.0.0:${port}`)
})
