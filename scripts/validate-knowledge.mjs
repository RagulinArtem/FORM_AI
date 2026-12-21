import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'

const contributionSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,79}$/),
  kind: z.enum(['exercise', 'progression_rule', 'source']),
  sport: z.enum(['strength', 'basketball', 'street_workout', 'general']),
  exerciseIds: z.array(z.string()),
  title: z.string().min(5).max(160),
  summary: z.string().min(30).max(1500),
  evidenceNote: z.string().min(20).max(1000),
  source: z.object({
    title: z.string().min(5).max(300),
    url: z.string().url().startsWith('https://'),
    authors: z.string().min(2).max(300),
    year: z.number().int().min(1900).max(2100),
    doiOrPmid: z.string().max(120),
  }).strict(),
  contributor: z.string().min(2).max(80),
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  status: z.enum(['draft', 'reviewed', 'approved']),
  review: z.object({
    sourceOpened: z.boolean(),
    claimMatchesSource: z.boolean(),
    reviewer: z.string().max(80),
  }).strict(),
}).strict()

const directory = path.resolve('data/contributions')
const exercises = JSON.parse(await fs.readFile('data/exercises.json', 'utf8'))
const exerciseIds = new Set(exercises.map((exercise) => exercise.id))
const files = (await fs.readdir(directory)).filter((file) => file.endsWith('.json'))
const ids = new Set()
const errors = []

for (const file of files) {
  let input
  try {
    input = JSON.parse(await fs.readFile(path.join(directory, file), 'utf8'))
  } catch (error) {
    errors.push(`${file}: invalid JSON — ${error.message}`)
    continue
  }

  const result = contributionSchema.safeParse(input)
  if (!result.success) {
    for (const issue of result.error.issues) {
      errors.push(`${file}: ${issue.path.join('.') || 'root'} — ${issue.message}`)
    }
    continue
  }

  const contribution = result.data
  if (ids.has(contribution.id)) errors.push(`${file}: duplicate id ${contribution.id}`)
  ids.add(contribution.id)

  for (const exerciseId of contribution.exerciseIds) {
    if (!exerciseIds.has(exerciseId)) errors.push(`${file}: unknown exerciseId ${exerciseId}`)
  }
  if (contribution.kind === 'exercise' && contribution.exerciseIds.length === 0) {
    errors.push(`${file}: exercise contribution must reference at least one exerciseId`)
  }
  if (['reviewed', 'approved'].includes(contribution.status)) {
    if (!contribution.review.sourceOpened || !contribution.review.claimMatchesSource || !contribution.review.reviewer) {
      errors.push(`${file}: reviewed/approved contribution requires both checks and reviewer`)
    }
  }
  if (Number.isNaN(Date.parse(`${contribution.createdAt}T00:00:00Z`))) {
    errors.push(`${file}: invalid createdAt date`)
  }
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(`Validated ${files.length} knowledge contribution(s).`)
}
