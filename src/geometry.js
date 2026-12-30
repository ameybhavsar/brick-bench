import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PH, COLORS, localDims, partHeight } from './parts.js'

// Every geometry is centred on its footprint in x/z with its underside at
// y = 0, in the part's unrotated orientation.

const GAP = 0.012     // shaved off each side so seams between bricks read
const STUD_R = 0.3
const STUD_H = 0.19

function strip(g) {
  const n = g.index ? g.toNonIndexed() : g
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k)
  n.clearGroups()
  return n
}
const merge = list => mergeGeometries(list.map(strip), false)

function box(w, d, H) {
  const g = new RoundedBoxGeometry(w - 2 * GAP, H, d - 2 * GAP, 2, 0.035)
  g.translate(0, H / 2, 0)
  return g
}

function stud(x, z, y) {
  const g = new THREE.CylinderGeometry(STUD_R, STUD_R, STUD_H, 20)
  g.translate(x, y + STUD_H / 2, z)
  return g
}

// pitch < 1 pulls the studs in slightly, so they stay inside a round part.
function studGrid(w, d, y, out = [], pitch = 1) {
  for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) {
    out.push(stud((-w / 2 + 0.5 + i) * pitch, (-d / 2 + 0.5 + j) * pitch, y))
  }
  return out
}

// Wedge that is tall at +z and runs down to a small lip at -z. Slopes two or
// more deep keep one studded row along the top.
function slope(w, d, H) {
  const z0 = -d / 2 + GAP, z1 = d / 2 - GAP
  const lip = Math.min(0.12, H * 0.25)
  const flat = d >= 2 ? d / 2 - 1 : z1 - 0.12
  const s = new THREE.Shape()
  s.moveTo(z0, 0); s.lineTo(z1, 0); s.lineTo(z1, H); s.lineTo(flat, H); s.lineTo(z0, lip); s.closePath()
  const depth = w - 2 * GAP
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false })
  g.rotateY(-Math.PI / 2)
  g.translate(depth / 2, 0, 0)
  const list = [g]
  if (d >= 2) for (let i = 0; i < w; i++) list.push(stud(-w / 2 + 0.5 + i, d / 2 - 0.5, H))
  return merge(list)
}

function cylinder(rTop, rBottom, H, seg = 32) {
  const g = new THREE.CylinderGeometry(rTop, rBottom, H, seg)
  g.translate(0, H / 2, 0)
  return g
}

// A short straight collar, then the taper, with one stud on the tip.
function cone(w, H) {
  const r = w / 2 - GAP, collar = 0.22
  const taper = new THREE.CylinderGeometry(w === 1 ? 0.32 : 0.42, r, H - collar, 32)
  taper.translate(0, collar + (H - collar) / 2, 0)
  return merge([cylinder(r, r, collar), taper, stud(0, 0, H)])
}

// Tyre and hub turning about the local x axis. Two material groups: tyre, hub.
function wheel() {
  const turn = g => { g.rotateZ(Math.PI / 2); g.translate(0, 1, 0); return g }
  const tyre = merge([
    turn(new THREE.CylinderGeometry(1, 1, 0.56, 40)),
    turn(new THREE.CylinderGeometry(0.93, 0.93, 0.72, 40)),
  ])
  const hub = merge([
    turn(new THREE.CylinderGeometry(0.56, 0.56, 0.78, 28)),
    turn(new THREE.CylinderGeometry(0.2, 0.2, 0.88, 16)),
  ])
  return mergeGeometries([tyre, hub], true)
}

const cache = new Map()

export function partGeometry(p) {
  const [w, d] = localDims(p)
  const h = partHeight(p)
  const key = `${p.t}|${w}|${d}|${h}`
  if (cache.has(key)) return cache.get(key)

  const H = h * PH
  let g
  switch (p.t) {
    case 'brick':
    case 'plate': g = merge(studGrid(w, d, H, [box(w, d, H)])); break
    case 'tile': g = merge([box(w, d, H)]); break
    case 'slope': g = slope(w, d, H); break
    case 'round':
    case 'roundPlate': g = merge(studGrid(w, w, H, [cylinder(w / 2 - GAP, w / 2 - GAP, H)], 0.92)); break
    case 'cone': g = cone(w, H); break
    case 'wheel': g = wheel(); break
    default: throw new Error(`Unknown part type: ${p.t}`)
  }
  cache.set(key, g)
  return g
}

const mats = new Map()

export function materialFor(color) {
  if (mats.has(color)) return mats.get(color)
  const def = COLORS[color] ?? COLORS.red
  const m = def.glass
    ? new THREE.MeshPhysicalMaterial({
        color: def.hex, roughness: 0.06, metalness: 0, transparent: true, opacity: 0.6,
        depthWrite: false, envMapIntensity: 1.6, clearcoat: 1, clearcoatRoughness: 0.05,
      })
    : new THREE.MeshPhysicalMaterial({
        color: def.hex, roughness: 0.34, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.3,
      })
  mats.set(color, m)
  return m
}

export function partMaterial(p) {
  return p.t === 'wheel' ? [materialFor(p.c), materialFor('lightGray')] : materialFor(p.c)
}
