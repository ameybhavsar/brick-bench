import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import '@fontsource-variable/rubik'
import './style.css'
import { PH, COLORS, partHeight, partName, cells, cellKey } from './parts.js'
import { SETS } from './sets.js'
import { partGeometry, partMaterial } from './geometry.js'
import { wake, snap, setSound } from './audio.js'
import { createReel } from './reel.js'

const $ = s => document.querySelector(s)
const STORE = 'brick-bench:my-build'
const RATE = 7        // bricks per second at 1×
const FLIGHT = 0.55   // seconds a brick takes to fly in at 1×
const DROP = 7        // how far above its seat a brick starts
const MAX_Y = 120     // tallest allowed build, in plates

// ?reel turns the page into a scripted, frame-stepped showreel for recording.
const REEL = new URLSearchParams(location.search).has('reel')

// ───────────────────────────── Scene ─────────────────────────────

const stage = $('#stage')
const canvas = $('#view')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: REEL })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
renderer.toneMapping = THREE.NeutralToneMapping

const scene = new THREE.Scene()
const SKY = new THREE.Color('#cfe2ee')
scene.background = SKY
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.6

const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 600)
camera.position.set(20, 16, 26)
const controls = new OrbitControls(camera, canvas)
controls.enableDamping = true
controls.maxPolarAngle = Math.PI / 2 - 0.04
controls.minDistance = 5
controls.maxDistance = 140
controls.autoRotateSpeed = 0.9

scene.add(new THREE.HemisphereLight(0xffffff, 0xa9c2d4, 0.7))
const sun = new THREE.DirectionalLight(0xffffff, 2.4)
sun.position.set(-12, 32, 15)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.025
sun.shadow.camera.near = 1
sun.shadow.camera.far = 120
scene.add(sun)

const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), new THREE.ShadowMaterial({ opacity: 0.16 }))
ground.rotation.x = -Math.PI / 2
ground.position.y = -0.24
ground.receiveShadow = true
scene.add(ground)

const baseGroup = new THREE.Group()
const modelGroup = new THREE.Group()
scene.add(baseGroup, modelGroup)
let baseMesh = null

const baseStud = new THREE.CylinderGeometry(0.3, 0.3, 0.19, 16).translate(0, 0.095, 0)

function buildBase({ size, color, studs }) {
  for (const o of baseGroup.children) { if (o === baseMesh) o.geometry.dispose(); o.material.dispose() }
  baseGroup.clear()
  const mat = new THREE.MeshPhysicalMaterial({ color: COLORS[color].hex, roughness: 0.42, clearcoat: 0.25, clearcoatRoughness: 0.4 })
  baseMesh = new THREE.Mesh(new RoundedBoxGeometry(size, 0.24, size, 2, 0.05), mat)
  baseMesh.position.y = -0.12
  baseMesh.receiveShadow = true
  baseMesh.castShadow = true
  baseGroup.add(baseMesh)
  if (studs) {
    const inst = new THREE.InstancedMesh(baseStud, mat.clone(), size * size)
    const m = new THREE.Matrix4()
    let n = 0
    for (let x = 0; x < size; x++) for (let z = 0; z < size; z++) {
      inst.setMatrixAt(n++, m.makeTranslation(x + 0.5 - size / 2, 0, z + 0.5 - size / 2))
    }
    inst.receiveShadow = true
    baseGroup.add(inst)
  }
  const half = size / 2 + 8
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half })
  sun.shadow.camera.updateProjectionMatrix()
}

// ───────────────────────────── State ─────────────────────────────

function loadMine() {
  try {
    const parts = JSON.parse(localStorage.getItem(STORE) || '[]')
    return Array.isArray(parts) ? parts.filter(p => p && COLORS[p.c] && Number.isInteger(p.x)) : []
  } catch { return [] }
}

const mine = { id: 'mine', name: 'My build', base: { color: 'green', studs: true, size: 28 }, parts: loadMine() }
const ALL = [...SETS, mine]

const state = {
  set: null,
  parts: [],
  meshes: [],
  anim: [],        // 0 = away, 1 = seated, per brick
  count: 0,        // how many bricks should be seated (fractional while playing)
  playing: 0,      // 1 building, -1 taking apart, 0 paused
  speed: 1,
  explode: 0,
  loop: false,
  holdUntil: 0,
  holdDir: 0,
  spin: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  edit: false,
}

const tool = { mode: 'place', t: 'brick', w: 2, d: 4, h: undefined, r: 0, c: 'red' }
const occ = new Map()
const undoStack = []

// ───────────────────────────── Model ─────────────────────────────

function makeMesh(p, i = 0) {
  const mesh = new THREE.Mesh(partGeometry(p), partMaterial(p))
  mesh.castShadow = true
  mesh.receiveShadow = true
  mesh.userData.part = p
  mesh.userData.spin = (i % 2 ? 1 : -1) * (0.5 + ((i * 37) % 10) / 14)
  return mesh
}

const easeOut = t => 1 - (1 - t) ** 3

// Put brick i where its animation value and the explode slider say it is.
function pose(i) {
  const p = state.parts[i], mesh = state.meshes[i], a = state.anim[i]
  mesh.visible = a > 0.001
  if (!mesh.visible) return
  const hx = p.x + p.w / 2, hy = p.y * PH, hz = p.z + p.d / 2
  const e = state.explode
  const glide = easeOut(Math.min(a / 0.7, 1))
  const press = Math.max((a - 0.7) / 0.3, 0)
  const lift = (DROP + (0.5 - DROP) * glide) * (1 - press * press)
  mesh.position.set(hx + hx * e * 0.45, hy + hy * e + lift, hz + hz * e * 0.45)
  mesh.rotation.y = p.r * Math.PI / 2 + (1 - glide) * mesh.userData.spin
  mesh.scale.setScalar(0.3 + 0.7 * easeOut(Math.min(a / 0.35, 1)))
}

function rebuildOcc() {
  occ.clear()
  for (const p of state.parts) for (const c of cells(p)) occ.set(cellKey(...c), p)
}

function loadSet(set, { instant = false, keepCamera = false } = {}) {
  setEraseTarget(null)
  for (const m of state.meshes) modelGroup.remove(m)
  state.set = set
  state.parts = set.parts
  state.edit = set.id === 'mine'
  state.meshes = state.parts.map(makeMesh)
  state.meshes.forEach(m => modelGroup.add(m))
  const n = state.parts.length
  state.anim = new Array(n).fill(instant ? 1 : 0)
  state.count = instant ? n : 0
  state.playing = instant ? 0 : 1
  state.holdUntil = 0
  state.explode = 0
  $('#explode').value = 0
  buildBase(set.base)
  rebuildOcc()
  if (!keepCamera) frameCamera()
  ghost.visible = false
  renderSetList()
  renderInventory()
  syncMode()
  lastPlaced = -1
}

function bounds(parts) {
  if (!parts.length) return null
  const min = new THREE.Vector3(Infinity, 0, Infinity), max = new THREE.Vector3(-Infinity, 0, -Infinity)
  for (const p of parts) {
    min.x = Math.min(min.x, p.x); max.x = Math.max(max.x, p.x + p.w)
    min.z = Math.min(min.z, p.z); max.z = Math.max(max.z, p.z + p.d)
    max.y = Math.max(max.y, (p.y + partHeight(p)) * PH)
  }
  return { min, max }
}

// ───────────────────────────── Camera ─────────────────────────────

const VIEW_DIR = new THREE.Vector3(0.78, 0.6, 1).normalize()
let camTween = null

function fitDistance(radius, cam) {
  const v = THREE.MathUtils.degToRad(cam.fov) / 2
  const h = Math.atan(Math.tan(v) * cam.aspect)
  return radius / Math.sin(Math.min(v, h))
}

function frameOf(parts, baseSize, wholePlate) {
  const b = bounds(parts)
  let center = new THREE.Vector3(0, 1.5, 0), radius = baseSize * 0.45
  if (b) {
    center = b.min.clone().add(b.max).multiplyScalar(0.5)
    radius = Math.max(b.max.clone().sub(b.min).length() / 2, 4.5)
  }
  if (wholePlate) { center.x = center.z = 0; radius = Math.max(radius, baseSize * 0.62) }
  return { center, radius }
}

// Where to look, allowing for how far the explode slider has spread the model.
function shot() {
  const { center, radius } = frameOf(state.parts, state.set.base.size, !REEL)
  center.y *= (REEL ? 0.95 : 0.8) * (1 + state.explode)
  return { center, dist: fitDistance(radius * (1 + 0.7 * state.explode) * (REEL ? 1.38 : 1.12), camera) }
}

function frameCamera() {
  const { center, dist } = shot()
  const to = center.clone().addScaledVector(VIEW_DIR, dist)
  camTween = { t: 0, p0: camera.position.clone(), p1: to, t0: controls.target.clone(), t1: center }
}

// Pull back as the model spreads, keeping whatever angle the user chose.
function followExplode() {
  const { center, dist } = shot()
  const dir = camera.position.clone().sub(controls.target).normalize()
  camTween = null
  controls.target.copy(center)
  camera.position.copy(center).addScaledVector(dir, dist)
}
controls.addEventListener('start', () => { camTween = null })

function resize() {
  const r = stage.getBoundingClientRect()
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setSize(Math.max(r.width, 1), Math.max(r.height, 1), false)
  camera.aspect = Math.max(r.width, 1) / Math.max(r.height, 1)
  camera.updateProjectionMatrix()
}
new ResizeObserver(resize).observe(stage)

// ───────────────────────────── Thumbnails ─────────────────────────────

const thumbCam = new THREE.PerspectiveCamera(26, 4 / 3, 0.1, 600)
const thumbs = new Map()

function renderThumb(set) {
  if (!set.parts.length) { thumbs.delete(set.id); return }
  const g = new THREE.Group()
  set.parts.forEach((p, i) => {
    const m = makeMesh(p, i)
    m.position.set(p.x + p.w / 2, p.y * PH, p.z + p.d / 2)
    m.rotation.y = p.r * Math.PI / 2
    g.add(m)
  })
  const { center, radius } = frameOf(set.parts, set.base.size, false)
  thumbCam.position.copy(center).addScaledVector(VIEW_DIR, fitDistance(radius * 1.02, thumbCam))
  thumbCam.lookAt(center)

  const hidden = [modelGroup, baseGroup, ground, ghost].filter(o => o.visible)
  hidden.forEach(o => { o.visible = false })
  scene.add(g)
  scene.background = null
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(2)
  renderer.setSize(152, 114, false)
  renderer.render(scene, thumbCam)
  thumbs.set(set.id, canvas.toDataURL('image/png'))
  scene.remove(g)
  scene.background = SKY
  hidden.forEach(o => { o.visible = true })
  resize()
}

// ───────────────────────────── Rail and tray ─────────────────────────────

const el = (tag, cls, text) => {
  const n = document.createElement(tag)
  if (cls) n.className = cls
  if (text != null) n.textContent = text
  return n
}
const pieces = n => (n === 1 ? '1 piece' : `${n} pieces`)

function swatch(node, color) {
  const def = COLORS[color]
  node.style.setProperty('--c', def.hex)
  node.classList.toggle('glass', !!def.glass)
}

function renderSetList() {
  const list = $('#sets')
  list.replaceChildren()
  for (const set of ALL) {
    const li = el('li', set.id === 'mine' ? 'mine' : '')
    const b = el('button')
    b.type = 'button'
    b.setAttribute('aria-current', String(set === state.set))
    const url = thumbs.get(set.id)
    let thumb
    if (url) { thumb = el('img', 'thumb'); thumb.src = url; thumb.alt = '' }
    else thumb = el('span', 'thumb empty', '+')
    const text = el('span')
    text.append(el('span', 'name', set.name), el('span', 'count', set.parts.length ? pieces(set.parts.length) : 'Start from an empty plate'))
    b.append(thumb, text)
    b.addEventListener('click', () => { wake(); setToolMode('place'); loadSet(set, { instant: set.id === 'mine' }) })
    li.append(b)
    list.append(li)
  }
}

let groups = []

function renderInventory() {
  const byKey = new Map()
  state.parts.forEach((p, i) => {
    const key = `${partName(p)}|${p.c}`
    if (!byKey.has(key)) byKey.set(key, { name: partName(p), c: p.c, idx: [] })
    byKey.get(key).idx.push(i)
  })
  groups = [...byKey.values()].sort((a, b) => b.idx.length - a.idx.length || a.name.localeCompare(b.name))
  const list = $('#inventory')
  list.replaceChildren()
  for (const g of groups) {
    const li = el('li')
    const sw = el('i', 'sw')
    swatch(sw, g.c)
    const nm = el('span', 'nm', g.name[0].toUpperCase() + g.name.slice(1))
    nm.append(el('span', 'cl', COLORS[g.c].name))
    g.ct = el('span', 'ct')
    g.li = li
    li.append(sw, nm, g.ct)
    list.append(li)
  }
  $('#partsTotal').textContent = pieces(state.parts.length)
  $('#benchTotal').textContent = pieces(state.parts.length)
}

function syncMode() {
  $('#partsPanel').hidden = state.edit
  $('#benchPanel').hidden = !state.edit
  controls.autoRotate = state.spin && !state.edit
  $('#spin').setAttribute('aria-pressed', String(controls.autoRotate))
  $('#spin').disabled = state.edit
  $('#explode').disabled = state.edit
  canvas.classList.toggle('placing', state.edit)
  $('#hint').textContent = state.edit
    ? 'Click to place a brick. R turns it, E switches to erase, drag to look around.'
    : 'Drag to look around, scroll to zoom.'
  $('#remix').textContent = 'Remix in My build'
  $('#remix').classList.remove('warn')
  remixArmed = false
}

// HUD, transport and inventory counts. Runs whenever the seated count changes.
let lastPlaced = -1, lastPlaying = null

function syncHud(placed) {
  const n = state.parts.length
  $('#stepN').textContent = placed
  $('#stepOf').textContent = `of ${n}`
  const p = state.parts[placed - 1]
  const sw = $('#stepSw')
  if (p) {
    swatch(sw, p.c)
    $('#stepPart').textContent = `${partName(p)[0].toUpperCase()}${partName(p).slice(1)}, ${COLORS[p.c].name.toLowerCase()}`
  } else {
    sw.removeAttribute('style')
    $('#stepPart').textContent = n ? 'Ready to build' : 'Pick a brick and click the plate'
  }
  const scrub = $('#scrub')
  scrub.max = n
  scrub.value = placed
  const play = $('#play')
  play.textContent = state.playing > 0 ? 'Pause' : placed >= n && n ? 'Rebuild' : 'Build'
  play.disabled = !n
  $('#apart').textContent = state.playing < 0 ? 'Pause' : 'Take apart'
  $('#apart').disabled = !n
  $('#back').disabled = placed <= 0
  $('#fwd').disabled = placed >= n
  $('#undo').disabled = !undoStack.length
  $('#clear').disabled = !mine.parts.length
  for (const g of groups) {
    let done = 0
    while (done < g.idx.length && g.idx[done] < placed) done++
    g.ct.textContent = `${done}/${g.idx.length}`
    g.li.classList.toggle('done', done === g.idx.length)
    g.li.classList.toggle('now', !!p && g.idx.includes(placed - 1) && placed < n)
  }
}

// ───────────────────────────── Transport ─────────────────────────────

function stopHold() { state.holdUntil = 0 }

$('#play').addEventListener('click', () => {
  wake(); stopHold()
  const n = state.parts.length
  if (state.playing > 0) state.playing = 0
  else { if (state.count >= n) state.count = 0; state.playing = 1 }
  lastPlaying = null
})
$('#apart').addEventListener('click', () => {
  wake(); stopHold()
  state.playing = state.playing < 0 ? 0 : state.count > 0 ? -1 : 0
  lastPlaying = null
})
function stepBy(d) {
  wake(); stopHold()
  state.playing = 0
  state.count = THREE.MathUtils.clamp(Math.floor(state.count + 1e-6) + d, 0, state.parts.length)
}
$('#back').addEventListener('click', () => stepBy(-1))
$('#fwd').addEventListener('click', () => stepBy(1))
$('#scrub').addEventListener('input', e => { wake(); stopHold(); state.playing = 0; state.count = +e.target.value })

function radio(group, onPick) {
  group.addEventListener('click', e => {
    const b = e.target.closest('[role=radio]')
    if (!b) return
    for (const o of group.querySelectorAll('[role=radio]')) o.setAttribute('aria-checked', String(o === b))
    onPick(b)
  })
}
radio($('#speed'), b => { state.speed = +b.dataset.v })

function toggle(btn, onChange) {
  btn.addEventListener('click', () => {
    const on = btn.getAttribute('aria-pressed') !== 'true'
    btn.setAttribute('aria-pressed', String(on))
    onChange(on)
  })
}
toggle($('#spin'), on => { state.spin = on; controls.autoRotate = on && !state.edit })
toggle($('#sound'), on => { setSound(on); if (on) wake() })
toggle($('#loop'), on => {
  state.loop = on
  stopHold()
  if (on && !state.playing && state.parts.length) state.playing = state.count >= state.parts.length ? -1 : 1
})
$('#explode').addEventListener('input', e => { state.explode = +e.target.value; followExplode() })

// ───────────────────────────── Workbench ─────────────────────────────

const PALETTE = [
  ['Bricks', [['1×1', 'brick', 1, 1], ['1×2', 'brick', 1, 2], ['1×4', 'brick', 1, 4], ['2×2', 'brick', 2, 2], ['2×4', 'brick', 2, 4]]],
  ['Plates', [['1×2', 'plate', 1, 2], ['2×2', 'plate', 2, 2], ['2×4', 'plate', 2, 4], ['4×4', 'plate', 4, 4]]],
  ['Tiles', [['1×2', 'tile', 1, 2], ['2×2', 'tile', 2, 2]]],
  ['Slopes', [['2×1', 'slope', 1, 2], ['2×2', 'slope', 2, 2], ['Low 1×1', 'slope', 1, 1, 2]]],
  ['Round', [['Brick 1×1', 'round', 1, 1], ['Brick 2×2', 'round', 2, 2], ['Plate', 'roundPlate', 1, 1], ['Cone 1×1', 'cone', 1, 1], ['Cone 2×2', 'cone', 2, 2]]],
  ['Wheels', [['Wheel', 'wheel', 1, 2]]],
]

const ghostMat = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.55, depthWrite: false, roughness: 0.4 })
const eraseMat = new THREE.MeshStandardMaterial({ color: '#ff4a3d', emissive: '#c91a09', emissiveIntensity: 0.7, transparent: true, opacity: 0.8 })
const ghost = new THREE.Mesh(new THREE.BufferGeometry(), ghostMat)
ghost.visible = false
scene.add(ghost)

// The part the current tool would make, as a footprint in the world.
function toolPart(x = 0, y = 0, z = 0) {
  const turned = tool.r % 2
  return {
    t: tool.t, x, y, z,
    w: turned ? tool.d : tool.w, d: turned ? tool.w : tool.d,
    r: tool.r, c: tool.t === 'wheel' ? 'black' : tool.c,
    ...(tool.h ? { h: tool.h } : {}),
  }
}

function syncGhost() {
  const p = toolPart()
  ghost.geometry = partGeometry(p)
  ghost.rotation.y = p.r * Math.PI / 2
  hoverDirty = true
}

function renderBench() {
  const pal = $('#palette')
  for (const [label, items] of PALETTE) {
    pal.append(el('h3', '', label))
    const row = el('div', 'row')
    for (const [name, t, w, d, h] of items) {
      const b = el('button', '', name)
      b.type = 'button'
      b.setAttribute('role', 'radio')
      b.setAttribute('aria-checked', String(t === tool.t && w === tool.w && d === tool.d))
      b.addEventListener('click', () => {
        Object.assign(tool, { t, w, d, h, mode: 'place' })
        for (const o of pal.querySelectorAll('button')) o.setAttribute('aria-checked', String(o === b))
        setToolMode('place')
        syncGhost()
      })
      row.append(b)
    }
    pal.append(row)
  }
  const colors = $('#colors')
  for (const [key, def] of Object.entries(COLORS)) {
    const b = el('button', def.glass ? 'glass' : '')
    b.type = 'button'
    b.title = def.name
    b.setAttribute('aria-label', def.name)
    b.setAttribute('role', 'radio')
    b.setAttribute('aria-checked', String(key === tool.c))
    b.style.setProperty('--c', def.hex)
    b.dataset.v = key
    colors.append(b)
  }
  radio(colors, b => { tool.c = b.dataset.v; setToolMode('place') })
  radio($('#tools'), b => setToolMode(b.dataset.v))
}

function setToolMode(mode) {
  tool.mode = mode
  for (const o of $('#tools').querySelectorAll('[role=radio]')) o.setAttribute('aria-checked', String(o.dataset.v === mode))
  if (mode === 'place') setEraseTarget(null)
  hoverDirty = true
}

function rotateTool() { tool.r = (tool.r + 1) % 4; syncGhost() }

function saveMine() {
  try { localStorage.setItem(STORE, JSON.stringify(mine.parts)) } catch { /* storage full or blocked: keep working in memory */ }
  clearTimeout(saveMine.t)
  saveMine.t = setTimeout(() => { renderThumb(mine); renderSetList() }, 500)
}

function pushUndo() {
  undoStack.push(JSON.stringify(mine.parts))
  if (undoStack.length > 100) undoStack.shift()
}

function replaceMine(parts) {
  mine.parts = parts
  saveMine()
  loadSet(mine, { instant: true, keepCamera: state.set === mine })
}

function undo() {
  if (!state.edit || !undoStack.length) return
  replaceMine(JSON.parse(undoStack.pop()))
}

// Bricks only snap to what is seated, so finish any build in flight first.
function settle() {
  const n = state.parts.length
  if (state.count >= n && !state.playing) return false
  state.count = n
  state.playing = 0
  stopHold()
  state.anim.fill(1)
  return true
}

function collides(p) {
  for (const c of cells(p)) if (occ.has(cellKey(...c))) return true
  return false
}

const ray = new THREE.Raycaster()
const ndc = new THREE.Vector2()
let hoverDirty = false, pointerIn = false, place = null, eraseTarget = null

function setEraseTarget(mesh) {
  if (eraseTarget === mesh) return
  if (eraseTarget) eraseTarget.material = partMaterial(eraseTarget.userData.part)
  eraseTarget = mesh
  if (mesh) mesh.material = eraseMat
}

function setPointer(e) {
  const r = canvas.getBoundingClientRect()
  ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
}

function updateHover(erasing = tool.mode === 'erase') {
  hoverDirty = false
  place = null
  ghost.visible = false
  if (!state.edit || !pointerIn || state.count < state.parts.length) { setEraseTarget(null); return }
  ray.setFromCamera(ndc, camera)
  const hit = ray.intersectObjects([...state.meshes, baseMesh], false)[0]
  if (!hit) { setEraseTarget(null); return }
  if (erasing) { setEraseTarget(hit.object === baseMesh ? null : hit.object); return }
  setEraseTarget(null)

  const p = toolPart()
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld)
  let y = 0, side = false
  if (hit.object !== baseMesh) {
    const under = hit.object.userData.part
    const top = under.y + partHeight(under)
    if (normal.y > 0.5 || hit.point.y > top * PH - 0.02) y = top
    else { y = under.y; side = true }
  }
  const at = side ? hit.point.clone().addScaledVector(normal, 0.5) : hit.point
  p.x = Math.round(at.x - p.w / 2)
  p.z = Math.round(at.z - p.d / 2)
  p.y = y
  while (collides(p) && p.y < MAX_Y) p.y++
  const half = state.set.base.size / 2
  const ok = p.x >= -half && p.z >= -half && p.x + p.w <= half && p.z + p.d <= half && p.y < MAX_Y
  place = ok ? p : null
  ghostMat.color.set(ok ? COLORS[p.c].hex : '#ff4a3d')
  ghost.position.set(p.x + p.w / 2, p.y * PH, p.z + p.d / 2)
  ghost.visible = true
}

function addPart(p) {
  pushUndo()
  mine.parts.push(p)
  const mesh = makeMesh(p, mine.parts.length)
  modelGroup.add(mesh)
  state.meshes.push(mesh)
  state.anim.push(0.62)
  state.count = mine.parts.length
  for (const c of cells(p)) occ.set(cellKey(...c), p)
  renderInventory()
  saveMine()
  lastPlaced = -1
}

function removePart(mesh) {
  const i = state.meshes.indexOf(mesh)
  if (i < 0) return
  pushUndo()
  setEraseTarget(null)
  modelGroup.remove(mesh)
  mine.parts.splice(i, 1)
  state.meshes.splice(i, 1)
  state.anim.splice(i, 1)
  state.count = mine.parts.length
  rebuildOcc()
  renderInventory()
  saveMine()
  snap(2, true)
  lastPlaced = -1
}

let downAt = null
canvas.addEventListener('pointerdown', e => { wake(); downAt = { x: e.clientX, y: e.clientY } })
canvas.addEventListener('pointermove', e => { pointerIn = true; setPointer(e); hoverDirty = true })
canvas.addEventListener('pointerleave', () => { pointerIn = false; hoverDirty = true })
canvas.addEventListener('pointerup', e => {
  const moved = downAt ? Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) : 99
  downAt = null
  if (!state.edit || e.button !== 0 || moved > 6) return
  if (settle()) return // the first click on a moving build just finishes it
  pointerIn = true
  setPointer(e)
  const erasing = tool.mode === 'erase' || e.shiftKey
  updateHover(erasing)
  if (erasing) { if (eraseTarget) removePart(eraseTarget) }
  else if (place) addPart(place)
  hoverDirty = true
})

$('#rotate').addEventListener('click', rotateTool)
$('#undo').addEventListener('click', undo)
$('#clear').addEventListener('click', () => {
  if (!mine.parts.length) return
  pushUndo()
  replaceMine([])
})

let remixArmed = false
$('#remix').addEventListener('click', () => {
  const b = $('#remix')
  if (mine.parts.length && !remixArmed) {
    remixArmed = true
    b.textContent = 'Replace what is in My build?'
    b.classList.add('warn')
    setTimeout(() => { if (remixArmed) syncMode() }, 4000)
    return
  }
  pushUndo()
  mine.parts = structuredClone(state.parts)
  saveMine()
  setToolMode('place')
  loadSet(mine, { instant: true })
})

addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey) {
    if (e.key.toLowerCase() === 'z' && state.edit) { e.preventDefault(); undo() }
    return
  }
  if (e.altKey) return
  const onControl = e.target.closest?.('input, button')
  const key = e.key.toLowerCase()
  if (state.edit && key === 'r') rotateTool()
  else if (state.edit && key === 'e') setToolMode(tool.mode === 'erase' ? 'place' : 'erase')
  else if (onControl) return
  else if (e.key === ' ') { e.preventDefault(); $('#play').click() }
  else if (e.key === 'ArrowRight') stepBy(1)
  else if (e.key === 'ArrowLeft') stepBy(-1)
})

// ───────────────────────────── Frame loop ─────────────────────────────

let prev = performance.now()

function tick(now) {
  requestAnimationFrame(tick)
  const dt = Math.max(0, Math.min((now - prev) / 1000, 0.05))
  prev = now
  advance(dt, now)
}

// Sound events are also logged with their time when recording, so the
// recorder can rebuild the soundtrack offline.
let clock = 0
const soundLog = []
function click(size, soft = false) {
  if (REEL) soundLog.push({ t: clock, size, soft })
  else snap(size, soft)
}

// Move everything on by dt seconds and draw one frame.
function advance(dt, now) {
  clock += dt
  const n = state.parts.length

  if (state.playing) {
    state.count += state.playing * RATE * state.speed * dt
    if (state.playing > 0 && state.count >= n) {
      state.count = n; state.playing = 0
      if (state.loop) { state.holdUntil = now + 1800; state.holdDir = -1 }
    } else if (state.playing < 0 && state.count <= 0) {
      state.count = 0; state.playing = 0
      if (state.loop) { state.holdUntil = now + 900; state.holdDir = 1 }
    }
  } else if (state.holdUntil && now >= state.holdUntil) {
    state.holdUntil = 0
    if (state.loop && n) state.playing = state.holdDir
  }

  const placed = Math.floor(state.count + 1e-6)
  const step = dt / (FLIGHT / Math.sqrt(state.speed))
  for (let i = 0; i < n; i++) {
    const goal = i < placed ? 1 : 0
    const a = state.anim[i]
    if (a !== goal) {
      const next = goal > a ? Math.min(1, a + step) : Math.max(0, a - step)
      state.anim[i] = next
      const p = state.parts[i]
      if (next === 1) click(p.w * p.d)
      else if (a === 1) click(p.w * p.d, true)
    }
    pose(i)
  }

  if (placed !== lastPlaced || state.playing !== lastPlaying) {
    lastPlaced = placed
    lastPlaying = state.playing
    syncHud(placed)
  }

  if (camTween) {
    camTween.t = Math.min(1, camTween.t + dt / 0.9)
    const k = easeOut(camTween.t)
    camera.position.lerpVectors(camTween.p0, camTween.p1, k)
    controls.target.lerpVectors(camTween.t0, camTween.t1, k)
    if (camTween.t === 1) camTween = null
  }
  controls.update(dt)
  if (hoverDirty) updateHover()
  renderer.render(scene, camera)
}

// ───────────────────────────── Start ─────────────────────────────

resize()
buildBase(SETS[0].base)
renderBench()
syncGhost()

if (REEL) {
  document.body.classList.add('reel')
  const brand = el('div', '')
  brand.id = 'reelBrand'
  brand.append($('.brand-mark').cloneNode(true), el('span', '', 'Brick Bench'))
  const title = el('div', '')
  title.id = 'reelTitle'
  const name = el('b'), count = el('span')
  title.append(name, count)
  stage.append(brand, title)
  resize()

  window.reel = createReel({
    sets: SETS,
    rate: RATE,
    log: soundLog,
    advance: dt => advance(dt, 0),
    show(set, speed, first, seconds) {
      state.speed = speed
      loadSet(set)
      name.textContent = set.name
      count.textContent = pieces(set.parts.length)
      // Start turned back by half of what the spin will cover, so the shot
      // passes through the model's best angle in the middle.
      const lead = 0.5 * seconds * controls.autoRotateSpeed * (2 * Math.PI / 60)
      camTween.p1.sub(camTween.t1).applyAxisAngle(new THREE.Vector3(0, 1, 0), lead).add(camTween.t1)
      if (first) { camera.position.copy(camTween.p1); controls.target.copy(camTween.t1); camTween = null }
    },
    takeApart(speed) { state.speed = speed; state.playing = -1 },
    explode(v) { state.explode = v; followExplode() },
  })
} else {
  for (const set of ALL) renderThumb(set)
  loadSet(SETS[0])
  requestAnimationFrame(tick)
}

// Handy when poking at the app from the console.
window.brickBench = { state, tool, SETS, mine, loadSet }
