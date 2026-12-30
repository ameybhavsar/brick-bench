// The ready-made sets. Each one is written as a small build script against
// Kit, then sorted into build order and centred on its baseplate.
//
// Conventions: y is in plates (a brick is 3). +z is the front of a model and
// +x its right, which is what the default camera looks at.

const FACE = { n: 0, w: 1, s: 2, e: 3 } // the side a slope runs down towards

function chunk(n, lead) {
  const out = []
  if (lead && n > lead + 1) { out.push(lead); n -= lead }
  while (n > 0) {
    const k = n >= 6 || n === 4 ? 4 : n === 5 ? 3 : n
    out.push(k)
    n -= k
  }
  return out
}

class Kit {
  constructor() { this.parts = []; this.ph = 0; this.down = false }

  // Parts added after phase(n) are built after everything in earlier phases.
  // down: build that phase top to bottom (for things that hang, like arms).
  phase(n, down = false) { this.ph = n; this.down = down; return this }

  add(t, x, y, z, w, d, c, extra = {}) {
    this.parts.push({ t, x, y, z, w, d, r: 0, c, ...extra, _ph: this.ph, _yk: this.down ? -y : y })
    return this
  }
  brick(x, y, z, w, d, c) { return this.add('brick', x, y, z, w, d, c) }
  plate(x, y, z, w, d, c) { return this.add('plate', x, y, z, w, d, c) }
  tile(x, y, z, w, d, c) { return this.add('tile', x, y, z, w, d, c) }
  slope(x, y, z, w, d, c, face, h) { return this.add('slope', x, y, z, w, d, c, { r: FACE[face], ...(h ? { h } : {}) }) }
  round(x, y, z, c, size = 1) { return this.add('round', x, y, z, size, size, c) }
  dot(x, y, z, c) { return this.add('roundPlate', x, y, z, 1, 1, c) }
  cone(x, y, z, c, size = 1) { return this.add('cone', x, y, z, size, size, c) }
  wheel(x, y, z, axis) {
    return axis === 'x'
      ? this.add('wheel', x, y, z, 1, 2, 'black')
      : this.add('wheel', x, y, z, 2, 1, 'black', { r: 1 })
  }

  // A row of 1-wide bricks along x or z, broken into real brick lengths.
  run(x, y, z, len, axis, c, { skip, lead = 0 } = {}) {
    const at = i => (axis === 'x' ? [x + i, z] : [x, z + i])
    let i = 0
    while (i < len) {
      if (skip && skip(...at(i))) { i++; continue }
      let n = 0
      while (i + n < len && !(skip && skip(...at(i + n)))) n++
      let off = i
      for (const k of chunk(n, lead)) {
        const [bx, bz] = at(off)
        if (axis === 'x') this.brick(bx, y, bz, k, 1, c)
        else this.brick(bx, y, bz, 1, k, c)
        off += k
      }
      i += n
    }
    return this
  }
}

// ───────────────────────────── Cottage ─────────────────────────────
function cottage(k) {
  const wall = 'tan', roof = 'red'
  const open = (x, z, L) =>
    (z === 5 && (x === 2 || x === 3) && L <= 2) ||             // front door
    (z === 5 && (x === 5 || x === 6) && (L === 1 || L === 2)) || // front window
    (x === 0 && (z === 2 || z === 3) && (L === 1 || L === 2)) || // side window
    (z === 0 && (x === 3 || x === 4) && (L === 1 || L === 2))    // back window

  for (let L = 0; L < 4; L++) {
    const y = L * 3
    const skip = (x, z) => open(x, z, L)
    if (L % 2 === 0) {
      k.run(0, y, 0, 8, 'x', wall, { skip }).run(0, y, 5, 8, 'x', wall, { skip })
      k.run(0, y, 1, 4, 'z', wall, { skip }).run(7, y, 1, 4, 'z', wall, { skip })
    } else {
      k.run(1, y, 0, 6, 'x', wall, { skip, lead: 2 }).run(1, y, 5, 6, 'x', wall, { skip, lead: 2 })
      k.run(0, y, 0, 6, 'z', wall, { skip, lead: 2 }).run(7, y, 0, 6, 'z', wall, { skip, lead: 2 })
    }
    if (L <= 2) k.brick(2, y, 5, 2, 1, 'blue')
    if (L === 1 || L === 2) {
      k.brick(5, y, 5, 2, 1, 'trBlue')
      k.brick(0, y, 2, 1, 2, 'trBlue')
      k.brick(3, y, 0, 2, 1, 'trBlue')
    }
  }

  // Roof: three stepped rows of slopes each side, gable ends filled in.
  const rows = [
    { y: 12, back: -1, front: 5, cuts: [4, 4] },
    { y: 15, back: 0, front: 4, cuts: [2, 4, 2] },
    { y: 18, back: 1, front: 3, cuts: [4, 4] },
  ]
  for (const r of rows) {
    let x = 0
    for (const w of r.cuts) {
      k.slope(x, r.y, r.back, w, 2, roof, 'n')
      k.slope(x, r.y, r.front, w, 2, roof, 's')
      x += w
    }
  }
  k.brick(0, 12, 1, 1, 4, wall).brick(7, 12, 1, 1, 4, wall)
  k.brick(0, 15, 2, 1, 2, wall).brick(7, 15, 2, 1, 2, wall)
  for (const x of [0, 4]) {
    k.slope(x, 21, 2, 4, 1, roof, 'n', 2)
    k.slope(x, 21, 3, 4, 1, roof, 's', 2)
  }

  // Chimney up the right-hand wall.
  for (let i = 0; i < 8; i++) k.brick(8, i * 3, 2, 1, 2, 'darkRed')
  k.plate(8, 24, 2, 1, 2, 'darkGray')

  // Garden: path, flowers and a tree.
  k.tile(2, 0, 6, 2, 2, 'lightGray').tile(2, 0, 8, 2, 2, 'lightGray')
  const flowers = [[5, 7, 'red'], [6, 8, 'yellow'], [0, 7, 'pink'], [5, 9, 'pink'], [-1, 8, 'yellow']]
  for (const [x, z, c] of flowers) k.dot(x, 0, z, 'green').dot(x, 1, z, c)

  k.brick(-4, 0, 2, 2, 2, 'brown').brick(-4, 3, 2, 2, 2, 'brown')
  k.plate(-5, 6, 1, 4, 4, 'green')
  k.brick(-5, 7, 1, 4, 2, 'green').brick(-5, 7, 3, 4, 2, 'green')
  k.brick(-5, 10, 1, 2, 4, 'lime').brick(-3, 10, 1, 2, 4, 'lime')
  k.brick(-4, 13, 2, 2, 2, 'green')
  k.plate(-4, 16, 2, 2, 2, 'lime')
}

// ───────────────────────────── Rocket ─────────────────────────────
function rocket(k) {
  k.plate(-2, 0, -2, 8, 8, 'darkGray').plate(6, 0, -2, 2, 8, 'darkGray')

  // Fins on all four sides, two steps each.
  k.slope(1, 1, -2, 2, 2, 'red', 'n').slope(1, 4, -1, 2, 1, 'red', 'n')
  k.slope(1, 1, 4, 2, 2, 'red', 's').slope(1, 4, 4, 2, 1, 'red', 's')
  k.slope(-2, 1, 1, 2, 2, 'red', 'w').slope(-1, 4, 1, 1, 2, 'red', 'w')
  k.slope(4, 1, 1, 2, 2, 'red', 'e').slope(4, 4, 1, 1, 2, 'red', 'e')

  // Body: nine courses, alternating direction so they lock.
  const tint = ['darkGray', 'white', 'white', 'white', 'white', 'white', 'white', 'red', 'white']
  tint.forEach((c, i) => {
    const y = 1 + i * 3
    if (i === 6) {
      k.brick(0, y, 0, 4, 2, c)
      k.brick(0, y, 2, 1, 2, c).brick(3, y, 2, 1, 2, c)
      k.brick(1, y, 2, 2, 1, c).brick(1, y, 3, 2, 1, 'trBlue')
    } else if (i % 2 === 0) {
      k.brick(0, y, 0, 4, 2, c).brick(0, y, 2, 4, 2, c)
    } else {
      k.brick(0, y, 0, 2, 4, c).brick(2, y, 0, 2, 4, c)
    }
  })

  // Shoulder, neck and nose.
  const top = 1 + tint.length * 3
  k.brick(1, top, 1, 2, 2, 'white')
  k.slope(0, top, 0, 4, 1, 'white', 'n').slope(0, top, 3, 4, 1, 'white', 's')
  k.slope(0, top, 1, 1, 2, 'white', 'w').slope(3, top, 1, 1, 2, 'white', 'e')
  k.round(1, top + 3, 1, 'white', 2)
  k.cone(1, top + 6, 1, 'red', 2)

  // Launch tower with an arm reaching the hull.
  k.phase(1)
  for (let i = 0; i < 7; i++) k.brick(6, 1 + i * 3, 1, 2, 2, i % 2 ? 'lightGray' : 'yellow')
  k.plate(4, 22, 1, 4, 2, 'yellow')
  k.dot(7, 23, 1, 'trRed').dot(7, 23, 2, 'trRed')
}

// ───────────────────────────── Race car ─────────────────────────────
function car(k) {
  const body = 'red'
  k.plate(0, 1, 0, 12, 4, 'black')

  // Lower body, tail lights at x=0 and headlights at x=11.
  k.brick(0, 2, 0, 1, 1, 'trRed').brick(0, 2, 1, 1, 2, body).brick(0, 2, 3, 1, 1, 'trRed')
  k.brick(1, 2, 0, 1, 4, body).brick(2, 2, 0, 2, 4, body)
  k.brick(4, 2, 0, 4, 2, body).brick(4, 2, 2, 4, 2, body)
  k.brick(8, 2, 0, 2, 4, body).brick(10, 2, 0, 1, 4, body)
  k.brick(11, 2, 0, 1, 1, 'trYellow').brick(11, 2, 1, 1, 2, 'black').brick(11, 2, 3, 1, 1, 'trYellow')

  // Deck with fenders over the wheels.
  k.plate(0, 5, -1, 4, 6, body).plate(4, 5, 0, 4, 4, body).plate(8, 5, -1, 4, 6, body)

  // Cabin base, seat and hood.
  k.brick(2, 6, 0, 2, 4, body)
  k.brick(4, 6, 0, 2, 1, body).brick(4, 6, 3, 2, 1, body).brick(4, 6, 1, 2, 2, 'black')
  k.brick(6, 6, 0, 2, 4, body)
  k.brick(8, 6, 0, 2, 4, body).slope(10, 6, 0, 2, 4, body, 'e')
  k.tile(8, 9, 1, 2, 2, 'white')

  // Glass, roof and stripe.
  k.slope(6, 9, 0, 2, 4, 'trBlue', 'e')
  k.brick(4, 9, 0, 2, 1, 'trBlue').brick(4, 9, 3, 2, 1, 'trBlue')
  k.slope(2, 9, 0, 2, 4, body, 'w')
  k.plate(3, 12, 0, 4, 4, body).tile(3, 13, 1, 4, 2, 'white')

  // Spoiler.
  k.brick(0, 6, 0, 1, 1, 'black').brick(0, 6, 3, 1, 1, 'black')
  k.plate(0, 9, -1, 2, 6, 'black')

  k.phase(1)
  k.wheel(1, 0, -1, 'z').wheel(1, 0, 4, 'z').wheel(9, 0, -1, 'z').wheel(9, 0, 4, 'z')
}

// ───────────────────────────── Robot ─────────────────────────────
function robot(k) {
  const limb = 'lightGray', joint = 'darkGray', chest = 'blue'
  for (const x of [0, 4]) {
    k.brick(x, 0, 1, 2, 3, joint)
    k.brick(x, 3, 1, 2, 2, limb).brick(x, 6, 1, 2, 2, limb)
  }
  k.plate(0, 9, 0, 6, 4, joint)

  for (const y of [10, 16]) k.brick(0, y, 0, 2, 4, chest).brick(2, y, 0, 2, 4, chest).brick(4, y, 0, 2, 4, chest)
  k.brick(0, 13, 0, 4, 2, chest).brick(4, 13, 0, 2, 2, chest)
  k.brick(0, 13, 2, 2, 2, chest).brick(4, 13, 2, 2, 2, chest)
  k.brick(2, 13, 2, 2, 1, chest).brick(2, 13, 3, 2, 1, 'trYellow')

  k.plate(-2, 19, 1, 10, 2, joint).plate(0, 19, 0, 6, 1, joint).plate(0, 19, 3, 6, 1, joint)

  // Head with a visor and two antennae.
  k.plate(2, 20, 1, 2, 2, limb)
  k.brick(1, 21, 0, 4, 2, limb).brick(1, 21, 2, 4, 1, limb).brick(1, 21, 3, 4, 1, joint)
  k.brick(1, 24, 0, 4, 2, limb).brick(1, 24, 2, 4, 1, limb).brick(1, 24, 3, 4, 1, 'trBlue')
  k.plate(1, 27, 0, 4, 4, limb)
  for (const x of [1, 4]) k.round(x, 28, 1, joint).dot(x, 31, 1, 'trRed')

  // Arms hang from the shoulder plate, so they go on last, top down.
  k.phase(1, true)
  for (const x of [-2, 6]) {
    k.brick(x, 16, 1, 2, 2, 'red')
    k.brick(x, 13, 1, 2, 2, limb).brick(x, 10, 1, 2, 2, limb)
    k.round(x, 7, 1, joint, 2)
  }
}

// ───────────────────────────── Castle ─────────────────────────────
function castle(k) {
  const stone = 'lightGray', dark = 'darkGray'

  // Corner towers, 3×3, six courses.
  for (const tx of [0, 10]) for (const tz of [0, 10]) {
    for (let L = 0; L < 6; L++) {
      const y = L * 3
      if (L % 2 === 0) k.brick(tx, y, tz, 3, 1, dark).brick(tx, y, tz + 1, 3, 2, dark)
      else k.brick(tx, y, tz, 1, 3, dark).brick(tx + 1, y, tz, 2, 3, dark)
    }
    for (const dx of [0, 2]) for (const dz of [0, 2]) k.brick(tx + dx, 18, tz + dz, 1, 1, dark)
  }

  // Curtain walls with a gate in the front one.
  const gate = (x, z) => z === 11 && x >= 5 && x <= 7
  for (let L = 0; L < 4; L++) {
    const y = L * 3, lead = L % 2 ? 3 : 0
    k.run(3, y, 1, 7, 'x', stone, { lead })
    k.run(1, y, 3, 7, 'z', stone, { lead })
    k.run(11, y, 3, 7, 'z', stone, { lead })
    if (L < 3) k.run(3, y, 11, 7, 'x', stone, { skip: gate })
    else k.brick(3, y, 11, 4, 1, stone).brick(7, y, 11, 3, 1, stone)
  }
  for (const i of [4, 6, 8]) {
    k.brick(i, 12, 1, 1, 1, stone).brick(i, 12, 11, 1, 1, stone)
    k.brick(1, 12, i, 1, 1, stone).brick(11, 12, i, 1, 1, stone)
  }
  k.plate(5, 0, 12, 3, 4, 'brown')

  // The keep, with a pointed roof and a flag.
  for (let L = 0; L < 8; L++) {
    const y = L * 3
    if (L % 2 === 0) k.brick(5, y, 5, 3, 1, stone).brick(5, y, 6, 3, 2, stone)
    else k.brick(5, y, 5, 1, 3, stone).brick(6, y, 5, 2, 3, stone)
  }
  k.slope(5, 24, 5, 3, 1, 'blue', 'n').slope(5, 24, 7, 3, 1, 'blue', 's')
  k.slope(5, 24, 6, 1, 1, 'blue', 'w').slope(7, 24, 6, 1, 1, 'blue', 'e')
  k.brick(6, 24, 6, 1, 1, 'blue')
  k.round(6, 27, 6, dark).round(6, 30, 6, dark)
  k.plate(6, 33, 6, 2, 1, 'red')
}

// ───────────────────────────── Duck ─────────────────────────────
function duck(k) {
  const y = 'yellow'
  k.plate(2, 0, 0, 3, 2, 'orange').plate(2, 0, 2, 3, 2, 'orange')
  k.brick(1, 1, 0, 4, 2, y).brick(1, 1, 2, 4, 2, y)
  k.brick(0, 4, 0, 2, 4, y).brick(2, 4, 0, 4, 2, y).brick(2, 4, 2, 4, 2, y)

  k.plate(0, 7, 0, 1, 4, y).plate(1, 7, -1, 2, 6, y).plate(3, 7, 0, 2, 4, y).plate(5, 7, 0, 1, 4, y)

  // Tail up at the back, neck and chest at the front.
  k.slope(0, 8, 0, 2, 4, y, 'e')
  k.brick(3, 8, 0, 2, 4, y).slope(5, 8, 0, 1, 4, y, 'e')

  // Beak sandwiched under the head.
  k.plate(3, 11, 0, 2, 4, y).plate(5, 11, 0, 1, 1, y).plate(5, 11, 3, 1, 1, y)
  k.plate(5, 11, 1, 3, 2, 'orange').plate(6, 12, 1, 2, 2, 'orange')

  k.brick(3, 12, 0, 2, 4, y).brick(5, 12, 0, 1, 4, y)
  k.brick(3, 15, 0, 1, 4, y).brick(5, 15, 0, 1, 4, y)
  k.brick(4, 15, 0, 1, 1, 'black').brick(4, 15, 1, 1, 2, y).brick(4, 15, 3, 1, 1, 'black')
  k.plate(3, 18, 1, 3, 2, y)

  // Wings hang under the wide plate.
  k.phase(1)
  k.brick(1, 4, -1, 2, 1, y).brick(1, 4, 4, 2, 1, y)
}

// ───────────────────────────── Fighter jet ─────────────────────────────
// Nose towards +x, flying on a clear stand.
function jet(k) {
  const skin = 'lightGray', dark = 'darkGray'
  const Y = 10 // underside of the fuselage

  k.plate(6, 0, -1, 4, 4, 'black')
  for (const y of [1, 4, 7]) k.brick(7, y, 0, 2, 2, 'trClear')

  // Belly, and the mid wing panels that hang one plate below the main wing.
  k.plate(1, Y, 0, 6, 2, skin).plate(7, Y, 0, 6, 2, skin)
  k.plate(3, Y, 2, 6, 4, skin).plate(3, Y, -4, 6, 4, skin)

  // Main wing, wing tips, tailplane and the rest of the fuselage floor.
  k.plate(3, Y + 1, -2, 8, 6, skin)
  k.plate(3, Y + 1, 4, 4, 4, skin).plate(3, Y + 1, -6, 4, 4, skin)
  k.plate(0, Y + 1, -3, 2, 8, skin).plate(2, Y + 1, 0, 1, 2, skin)
  k.plate(11, Y + 1, 0, 6, 2, skin)
  k.tile(3, Y + 2, 7, 4, 1, 'red').tile(3, Y + 2, -6, 4, 1, 'red')
  k.tile(5, Y + 2, 2, 2, 2, 'blue').tile(5, Y + 2, -2, 2, 2, 'blue')

  // Fuselage: afterburner, body, intakes and a long nose.
  k.brick(0, Y + 2, 0, 1, 2, 'trYellow').brick(1, Y + 2, 0, 1, 2, dark)
  k.brick(2, Y + 2, 0, 4, 2, skin).brick(6, Y + 2, 0, 4, 2, skin).brick(10, Y + 2, 0, 3, 2, skin)
  k.brick(9, Y + 2, -1, 2, 1, dark).brick(9, Y + 2, 2, 2, 1, dark)
  k.slope(13, Y + 2, 0, 4, 2, dark, 'e')

  // Spine and canopy.
  k.slope(7, Y + 5, 0, 2, 2, skin, 'w')
  k.brick(9, Y + 5, 0, 2, 2, 'trBlue').slope(11, Y + 5, 0, 2, 2, 'trBlue', 'e')

  // Twin swept tail fins.
  k.plate(0, Y + 5, -1, 4, 4, skin)
  for (const z of [-1, 2]) {
    k.slope(0, Y + 6, z, 3, 1, dark, 'e')
    k.slope(0, Y + 9, z, 1, 1, 'red', 'e')
  }
}

// ───────────────────────────── Moon rover ─────────────────────────────
// Six wheels, a solar panel on a mast, a camera mast and an antenna.
function rover(k) {
  const body = 'yellow', frame = 'darkGray', trim = 'lightGray', gold = 'white'
  k.plate(0, 2, 0, 8, 4, frame)

  k.brick(0, 3, 0, 1, 4, trim)
  k.brick(1, 3, 0, 2, 4, body).brick(3, 3, 0, 4, 2, body).brick(3, 3, 2, 4, 2, body)
  k.brick(7, 3, 0, 1, 1, 'trYellow').brick(7, 3, 1, 1, 2, trim).brick(7, 3, 3, 1, 1, 'trYellow')
  k.plate(0, 6, -1, 8, 6, trim)

  // On deck: power unit, panel mast and a gold hatch.
  k.brick(0, 7, 1, 1, 2, gold)
  k.brick(2, 7, 1, 2, 2, trim)
  k.tile(4, 7, 0, 2, 2, gold)
  k.tile(1, 10, -3, 4, 5, 'darkBlue').tile(1, 10, 2, 4, 5, 'darkBlue')

  // Camera mast at the front, antenna beside it.
  k.round(6, 7, 1, trim).round(6, 10, 1, trim)
  k.plate(6, 13, 1, 1, 2, frame)
  k.brick(6, 14, 1, 1, 2, 'black')
  k.dot(6, 17, 1, 'trBlue').dot(6, 17, 2, 'trBlue')
  k.round(5, 7, 3, trim).round(5, 10, 3, trim).dot(5, 13, 3, 'trRed')

  // Moonscape: rocks and a couple of crystals to find.
  k.round(9, 0, -3, frame, 2)
  k.slope(-3, 0, 4, 2, 2, frame, 'w')
  k.dot(9, 0, 4, 'trGreen').dot(10, 0, 5, 'trGreen').dot(10, 1, 5, 'trGreen')

  k.phase(1)
  for (const x of [0, 3, 6]) k.wheel(x, 0, -1, 'z').wheel(x, 0, 4, 'z')
}

const DEFS = [
  { id: 'cottage', name: 'Cottage', base: { color: 'green', studs: true }, build: cottage },
  { id: 'rocket', name: 'Rocket', base: { color: 'lightGray', studs: true }, build: rocket },
  { id: 'car', name: 'Race car', base: { color: 'darkGray', studs: false }, build: car },
  { id: 'robot', name: 'Robot', base: { color: 'white', studs: true }, build: robot },
  { id: 'castle', name: 'Castle', base: { color: 'green', studs: true }, build: castle },
  { id: 'duck', name: 'Duck', base: { color: 'azure', studs: true }, build: duck },
  { id: 'jet', name: 'Fighter jet', base: { color: 'azure', studs: true }, build: jet },
  { id: 'rover', name: 'Moon rover', base: { color: 'lightGray', studs: true }, build: rover },
]

function finalize(def) {
  const k = new Kit()
  def.build(k)
  const parts = k.parts
  parts.sort((a, b) => a._ph - b._ph || a._yk - b._yk || a.z - b.z || a.x - b.x)

  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (const p of parts) {
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w)
    z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d)
  }
  const dx = -Math.round((x0 + x1) / 2), dz = -Math.round((z0 + z1) / 2)
  for (const p of parts) { p.x += dx; p.z += dz; delete p._ph; delete p._yk }

  const span = Math.max(x1 - x0, z1 - z0) + 6
  const size = Math.max(16, span + (span % 2))
  return { id: def.id, name: def.name, base: { ...def.base, size }, parts }
}

export const SETS = DEFS.map(finalize)
