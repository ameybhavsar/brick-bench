// Sanity-check the set definitions: no two parts may share a cell, and every
// part must rest on (or hang from) something. Run with: npm run check
import { SETS } from '../src/sets.js'
import { cells, cellKey, partHeight, partName } from '../src/parts.js'

let bad = 0
for (const set of SETS) {
  const occ = new Map()
  for (const p of set.parts) {
    for (const [x, y, z] of cells(p)) {
      const k = cellKey(x, y, z)
      if (occ.has(k) && occ.get(k) !== p) {
        const o = occ.get(k)
        console.log(`  OVERLAP ${set.id}: ${partName(p)} @${p.x},${p.y},${p.z} hits ${partName(o)} @${o.x},${o.y},${o.z}`)
        bad++
        break
      }
      occ.set(k, p)
    }
  }
  for (const p of set.parts) {
    if (p.y === 0) continue
    const h = partHeight(p)
    let held = false
    for (let x = p.x; x < p.x + p.w && !held; x++)
      for (let z = p.z; z < p.z + p.d && !held; z++)
        held = occ.has(cellKey(x, p.y - 1, z)) || occ.has(cellKey(x, p.y + h, z))
    if (!held) { console.log(`  FLOATING ${set.id}: ${partName(p)} @${p.x},${p.y},${p.z}`); bad++ }
  }
  console.log(`${set.id.padEnd(8)} ${String(set.parts.length).padStart(4)} parts, base ${set.base.size}`)
}
console.log(bad ? `${bad} problem(s)` : 'all sets OK')
process.exit(bad ? 1 : 0)
