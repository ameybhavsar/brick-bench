// The scripted showreel used for recording (open the app with ?reel).
// Nothing here runs on a clock: the recorder calls frame() once per video
// frame, so the result is identical however long each frame takes to capture.

// Seconds per shot. build includes the last brick landing; hold is the pause
// on the finished model.
const SHOTS = [
  { set: 'rocket', build: 3.2, hold: 1.3 },
  { set: 'cottage', build: 4.6, hold: 1.3, apart: 1.9 },
  { set: 'car', build: 2.8, hold: 1.3 },
  { set: 'robot', build: 3.0, hold: 0.6, explode: true },
  { set: 'duck', build: 2.4, hold: 1.3 },
  { set: 'castle', build: 5.6, hold: 3.0 },
]

const smooth = t => t * t * (3 - 2 * t)

export function createReel(api, fps = 30) {
  const frames = sec => Math.max(1, Math.round(sec * fps))
  // Playback speed that seats n bricks in sec seconds, leaving room for the last flight.
  const speedFor = (n, sec) => n / (api.rate * (sec - 0.4))

  function* wait(sec) { for (let i = 0; i < frames(sec); i++) yield }
  function* ramp(sec, from, to) {
    const k = frames(sec)
    for (let i = 1; i <= k; i++) { api.explode(from + (to - from) * smooth(i / k)); yield }
  }

  function* script() {
    let first = true
    for (const shot of SHOTS) {
      const set = api.sets.find(s => s.id === shot.set)
      const n = set.parts.length
      const total = shot.build + shot.hold + (shot.explode ? 3.3 : 0) + (shot.apart || 0)
      api.show(set, speedFor(n, shot.build), first, total)
      first = false
      yield* wait(shot.build + shot.hold)
      if (shot.explode) {
        yield* ramp(1.2, 0, 0.85)
        yield* wait(0.7)
        yield* ramp(0.9, 0.85, 0)
        yield* wait(0.5)
      }
      if (shot.apart) {
        api.takeApart(speedFor(n, shot.apart))
        yield* wait(shot.apart)
      }
    }
  }

  const it = script()
  return {
    fps,
    events: api.log,
    // Draw the next frame. Returns false once the reel is over.
    frame() {
      const { done } = it.next()
      if (done) return false
      api.advance(1 / fps)
      return true
    },
  }
}
