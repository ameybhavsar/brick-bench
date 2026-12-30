// Tiny synthesised brick sounds. The context can only start after a user
// gesture, so everything is a no-op until wake() has been called from one.

let ctx = null
let noise = null
let enabled = true
let last = 0

export function wake() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return
    ctx = new AC()
    noise = ctx.createBuffer(1, ctx.sampleRate * 0.1, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  if (ctx.state === 'suspended') ctx.resume()
}

export function setSound(on) { enabled = on }

// size: rough stud count, bigger parts sound lower. soft: quieter, for take-apart.
export function snap(size = 2, soft = false) {
  if (!enabled || !ctx || ctx.state !== 'running') return
  const t = ctx.currentTime
  if (t - last < 0.03) return
  last = t
  const vol = soft ? 0.07 : 0.2

  const src = ctx.createBufferSource()
  src.buffer = noise
  const band = ctx.createBiquadFilter()
  band.type = 'bandpass'
  band.frequency.value = (soft ? 3600 : 2700) - Math.min(size, 12) * 90 + Math.random() * 500
  band.Q.value = 1.4
  const g = ctx.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.001, t + 0.05)
  src.connect(band).connect(g).connect(ctx.destination)
  src.start(t)
  src.stop(t + 0.06)

  if (soft) return
  const osc = ctx.createOscillator()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(330 - Math.min(size, 12) * 9, t)
  osc.frequency.exponentialRampToValueAtTime(120, t + 0.06)
  const g2 = ctx.createGain()
  g2.gain.setValueAtTime(0.16, t)
  g2.gain.exponentialRampToValueAtTime(0.001, t + 0.08)
  osc.connect(g2).connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.09)
}
