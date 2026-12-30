// Pure data + helpers for the brick system. No three.js in here so the
// set definitions can be checked from Node (npm run check).
//
// Units: 1 stud = 1 world unit. Heights are counted in plates (PH world units);
// a standard brick is 3 plates tall.

export const PH = 0.4

export const COLORS = {
  white: { name: 'White', hex: '#f2f3f2' },
  lightGray: { name: 'Light gray', hex: '#a3a8ab' },
  darkGray: { name: 'Dark gray', hex: '#5f6567' },
  black: { name: 'Black', hex: '#1d2226' },
  red: { name: 'Red', hex: '#c91a09' },
  darkRed: { name: 'Dark red', hex: '#7a1410' },
  orange: { name: 'Orange', hex: '#f58220' },
  yellow: { name: 'Yellow', hex: '#f6c917' },
  lime: { name: 'Lime', hex: '#a6ca3a' },
  green: { name: 'Green', hex: '#1f8a44' },
  azure: { name: 'Azure', hex: '#3fb6d6' },
  blue: { name: 'Blue', hex: '#0d5fc0' },
  darkBlue: { name: 'Dark blue', hex: '#143a6b' },
  purple: { name: 'Purple', hex: '#7c4a9e' },
  pink: { name: 'Pink', hex: '#f29ab8' },
  tan: { name: 'Tan', hex: '#dcc591' },
  brown: { name: 'Brown', hex: '#6b3d1e' },
  trClear: { name: 'Clear', hex: '#e6f4f8', glass: true },
  trBlue: { name: 'Clear blue', hex: '#7fd3ee', glass: true },
  trRed: { name: 'Clear red', hex: '#e02a1a', glass: true },
  trYellow: { name: 'Clear yellow', hex: '#ffd83a', glass: true },
  trGreen: { name: 'Clear green', hex: '#5fd17a', glass: true },
}

const DEFAULT_H = { brick: 3, plate: 1, tile: 1, slope: 3, round: 3, roundPlate: 1, cone: 3, wheel: 5 }

// A part is { t, x, y, z, w, d, r, c, h? } where x/y/z is the min corner on the
// grid, w/d is the footprint in the world (after rotation) and r is 0..3
// quarter turns.
export function partHeight(p) {
  if (p.h) return p.h
  if (p.t === 'cone' && p.w === 2) return 6
  return DEFAULT_H[p.t]
}

// Footprint before rotation: [along local x, along local z].
export function localDims(p) {
  return p.r % 2 ? [p.d, p.w] : [p.w, p.d]
}

export function partName(p) {
  const [lw, ld] = localDims(p)
  const lo = Math.min(p.w, p.d)
  const hi = Math.max(p.w, p.d)
  switch (p.t) {
    case 'brick': return `${lo}×${hi} brick`
    case 'plate': return `${lo}×${hi} plate`
    case 'tile': return `${lo}×${hi} tile`
    case 'slope': return ld === 1 ? `${ld}×${lw} low slope` : `${ld}×${lw} slope`
    case 'round': return `${p.w}×${p.w} round brick`
    case 'roundPlate': return '1×1 round plate'
    case 'cone': return `${p.w}×${p.w} cone`
    case 'wheel': return 'Wheel'
    default: return p.t
  }
}

export function* cells(p) {
  const h = partHeight(p)
  for (let x = p.x; x < p.x + p.w; x++)
    for (let z = p.z; z < p.z + p.d; z++)
      for (let y = p.y; y < p.y + h; y++) yield [x, y, z]
}

export const cellKey = (x, y, z) => `${x},${y},${z}`
