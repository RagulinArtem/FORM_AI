import { spawn } from 'node:child_process'

const args = process.argv.slice(2)
const children = [
  spawn(process.execPath, ['--watch', 'server/index.js'], {
    stdio: 'inherit',
    env: { ...process.env, PORT: '8787' },
  }),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--config', 'vite.config.mjs', '--configLoader', 'native', ...args], {
    stdio: 'inherit',
    env: process.env,
  }),
]

function stop(signal) {
  for (const child of children) child.kill(signal)
}
process.on('SIGINT', () => stop('SIGINT'))
process.on('SIGTERM', () => stop('SIGTERM'))
for (const child of children) {
  child.on('exit', (code) => {
    if (code && code !== 0) {
      stop('SIGTERM')
      process.exitCode = code
    }
  })
}
