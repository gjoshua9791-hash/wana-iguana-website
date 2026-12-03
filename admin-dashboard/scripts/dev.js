// Starts the dashboard API server and the Vite dev server together (works on
// Windows, macOS and Linux). Stop both with Ctrl+C.
import { spawn } from 'node:child_process'

const children = [
  spawn(process.execPath, ['--watch-path=server', 'server/index.js'], { stdio: 'inherit' }),
  spawn('npx', ['vite'], { stdio: 'inherit', shell: true }),
]

const stopAll = () => children.forEach(child => child.kill())
for (const child of children) child.on('exit', code => { if (code) { stopAll(); process.exit(code) } })
process.on('SIGINT', () => { stopAll(); process.exit(0) })
