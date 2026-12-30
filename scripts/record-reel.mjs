// Records the showreel to an MP4.
//
//   npm run dev            (in another terminal)
//   npm run record         -> demo/brick-bench-demo.mp4
//
// Headless Chrome opens the app in ?reel mode and steps it one frame at a
// time; each frame is screenshotted and piped to ffmpeg. The brick clicks are
// rebuilt from the app's sound log and muxed in afterwards.
// Needs ffmpeg on PATH and Google Chrome (or set CHROME to another Chromium).

import { spawn } from 'node:child_process'
import { mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { once } from 'node:events'
import path from 'node:path'
import puppeteer from 'puppeteer-core'

const URL_ = process.env.REEL_URL || 'http://localhost:5183/?reel'
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SIZE = Number(process.env.REEL_SIZE || 1080)
const OUT_DIR = path.resolve('demo')
const OUT = path.join(OUT_DIR, 'brick-bench-demo.mp4')
const TMP_VIDEO = path.join(OUT_DIR, '.video.mp4')
const TMP_AUDIO = path.join(OUT_DIR, '.audio.wav')

function run(cmd, args) {
  const p = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'pipe'] })
  let err = ''
  p.stderr.on('data', d => { err = (err + d).slice(-4000) })
  const done = once(p, 'close').then(([code]) => { if (code) throw new Error(`${cmd} exited ${code}\n${err}`) })
  return { p, done }
}

// ── Soundtrack: the same click the app synthesises live, done offline ──────

function mulberry(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function soundtrack(events, seconds, rate = 44100) {
  const out = new Float32Array(Math.ceil(seconds * rate))
  const rand = mulberry(7)
  let last = -1
  for (const e of events) {
    if (e.t - last < 0.03) continue
    last = e.t
    const at = Math.floor(e.t * rate)
    const size = Math.min(e.size, 12)

    // Noise burst through a band-pass, 50 ms.
    const f = (e.soft ? 3600 : 2700) - size * 90 + rand() * 500
    const w = (2 * Math.PI * f) / rate, alpha = Math.sin(w) / (2 * 1.4)
    const b0 = alpha / (1 + alpha), a1 = (-2 * Math.cos(w)) / (1 + alpha), a2 = (1 - alpha) / (1 + alpha)
    const vol = e.soft ? 0.07 : 0.2
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0
    const nb = Math.floor(0.05 * rate)
    for (let i = 0; i < nb && at + i < out.length; i++) {
      const x = rand() * 2 - 1
      const y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2
      x2 = x1; x1 = x; y2 = y1; y1 = y
      out[at + i] += y * vol * Math.pow(0.001 / vol, i / nb)
    }
    if (e.soft) continue

    // Low thunk: a triangle wave sweeping down, 80 ms.
    const f0 = 330 - size * 9
    let phase = 0
    const nt = Math.floor(0.08 * rate)
    for (let i = 0; i < nt && at + i < out.length; i++) {
      const sec = i / rate
      phase += (f0 * Math.pow(120 / f0, Math.min(sec / 0.06, 1))) / rate
      const tri = 4 * Math.abs((phase % 1) - 0.5) - 1
      out[at + i] += tri * 0.16 * Math.pow(0.001 / 0.16, i / nt)
    }
  }

  const pcm = Buffer.alloc(44 + out.length * 2)
  pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + out.length * 2, 4); pcm.write('WAVEfmt ', 8)
  pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(1, 22)
  pcm.writeUInt32LE(rate, 24); pcm.writeUInt32LE(rate * 2, 28); pcm.writeUInt16LE(2, 32); pcm.writeUInt16LE(16, 34)
  pcm.write('data', 36); pcm.writeUInt32LE(out.length * 2, 40)
  for (let i = 0; i < out.length; i++) pcm.writeInt16LE(Math.round(Math.tanh(out[i] * 1.6) * 30000), 44 + i * 2)
  return pcm
}

// ── Capture ────────────────────────────────────────────────────────────────

mkdirSync(OUT_DIR, { recursive: true })

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'],
  defaultViewport: { width: SIZE, height: SIZE, deviceScaleFactor: 1 },
})

try {
  const page = await browser.newPage()
  page.on('pageerror', e => console.error('page error:', e.message))
  await page.goto(URL_, { waitUntil: 'networkidle0' })
  await page.waitForFunction(() => window.reel)
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const fps = await page.evaluate(() => window.reel.fps)
  const gpu = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })
  console.log(`renderer: ${gpu}`)

  const enc = run('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png', '-i', '-',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-pix_fmt', 'yuv420p', '-r', String(fps),
    TMP_VIDEO,
  ])

  let n = 0
  const started = Date.now()
  while (await page.evaluate(() => window.reel.frame())) {
    const shot = await page.screenshot({ type: 'png', optimizeForSpeed: true })
    if (!enc.p.stdin.write(shot)) await once(enc.p.stdin, 'drain')
    if (++n % (fps * 5) === 0) console.log(`${(n / fps).toFixed(0)}s captured (${((Date.now() - started) / n).toFixed(0)} ms/frame)`)
  }
  enc.p.stdin.end()
  await enc.done

  const seconds = n / fps
  const events = await page.evaluate(() => window.reel.events)
  writeFileSync(TMP_AUDIO, soundtrack(events, seconds))

  await run('ffmpeg', [
    '-y', '-loglevel', 'error', '-i', TMP_VIDEO, '-i', TMP_AUDIO,
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', OUT,
  ]).done

  console.log(`${n} frames, ${seconds.toFixed(1)}s, ${events.length} sound events -> ${OUT}`)
} finally {
  rmSync(TMP_VIDEO, { force: true })
  rmSync(TMP_AUDIO, { force: true })
  await browser.close()
}
