import http from 'node:http'
import crypto from 'node:crypto'

const port = Number(process.env.PORT || 8788)
const expectedSecret = process.env.GATEWAY_SECRET || ''
const openRouterKey = process.env.OPENROUTER_API_KEY || ''

function authorized(value) {
  const actual = Buffer.from(value || '')
  const expected = Buffer.from(expectedSecret)
  return actual.length === expected.length && actual.length > 0 && crypto.timingSafeEqual(actual, expected)
}

const server = http.createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('Cache-Control', 'no-store')
  if (request.url === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json' })
    return response.end(JSON.stringify({ status: 'ok' }))
  }
  if (request.method !== 'POST' || request.url !== '/v1/chat/completions') {
    response.writeHead(404)
    return response.end()
  }
  if (!authorized(request.headers['x-gateway-key'])) {
    response.writeHead(401, { 'Content-Type': 'application/json' })
    return response.end(JSON.stringify({ error: 'Unauthorized' }))
  }
  if (!openRouterKey) {
    response.writeHead(503, { 'Content-Type': 'application/json' })
    return response.end(JSON.stringify({ error: 'OpenRouter key not configured' }))
  }
  try {
    const chunks = []
    let size = 0
    for await (const chunk of request) {
      size += chunk.length
      if (size > 1_000_000) throw new Error('Request too large')
      chunks.push(chunk)
    }
    const upstream = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${openRouterKey}`,
        'X-Title': 'Form AI',
      },
      body: Buffer.concat(chunks),
      signal: AbortSignal.timeout(60000),
    })
    response.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') || 'application/json' })
    response.end(Buffer.from(await upstream.arrayBuffer()))
  } catch (error) {
    response.writeHead(502, { 'Content-Type': 'application/json' })
    response.end(JSON.stringify({ error: error.message }))
  }
})

server.listen(port, '127.0.0.1', () => console.log(`Form AI gateway listening on 127.0.0.1:${port}`))
