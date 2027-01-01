// Where each frond and blade on the Beach grows from. The plants' model (art/beach/beach_plants.py) is one list of corners a patch, and says
// nothing of that; but every strap, blade and bladder is a run of corners of its own, foot first. So it can be read off as the page loads,
// and beach-look.ts can bend each about its foot without stretching it. No part of the engine is needed here, so that tests can run it.

/** Corners in metres, three numbers each, and the triangles between them. */
export type Patch = { corners: Float32Array; triangles: ArrayLike<number> }
/** The furthest from its foot that a corner can be told to be, in metres on each axis. */
export const rootsReach = .5
type Piece = { patch: number; first: number; last: number; blob: boolean; foot: [number, number, number]; /** What it sits on or goes on from, and the first of them all. */ on?: Piece; root: Piece; /** From the foot to the furthest corner of all that grows from it. */ long: number }
/** How far the piece's furthest corner is from a spot, or with `way` -1 its nearest. */
function furthest(corners: Float32Array, { first, last }: Piece, x: number, y: number, z: number, way: 1 | -1) {
  let most = way < 0 ? Infinity : 0
  for (let i = first * 3; i <= last * 3; i += 3) {
    const dx = corners[i] - x, dy = corners[i + 1] - y, dz = corners[i + 2] - z, far = dx * dx + dy * dy + dz * dz
    if (way < 0 ? far < most : far > most) most = far
  }
  return Math.sqrt(most)
}

/** For every corner of every patch four numbers of -32767 to 32767: how far its foot lies from it on each axis, as a share of `rootsReach`,
 *  and where along it a car's push is felt: halfway to this corner in a small frond, so that it bends as one, and here in a long one. */
export function rooted(patches: readonly Patch[]) {
  const pieces: Piece[] = [], at = (patch: number, i: number): [number, number, number] => { const c = patches[patch].corners; return [c[i * 3], c[i * 3 + 1], c[i * 3 + 2]] }
  for (const [patch, { corners, triangles }] of patches.entries()) {
    // A piece ends where no triangle reaches over to the next corner. `fan` is how many triangles meet at a corner.
    const count = corners.length / 3, over = new Int32Array(count + 1), fan = new Uint16Array(count)
    for (let t = 0; t < triangles.length; t += 3) {
      const a = triangles[t], b = triangles[t + 1], c = triangles[t + 2]
      over[Math.min(a, b, c)]++
      over[Math.max(a, b, c)]--
      fan[a]++; fan[b]++; fan[c]++
    }
    for (let i = 0, first = 0, open = 0; i < count; i++) {
      open += over[i]
      if (open) continue
      const p = at(patch, first), q = at(patch, Math.min(first + 1, i))
      // Bladders, swollen tips and flower heads are little domes, that begin with their top.
      const piece = { patch, first, last: i, blob: fan[first] > 4, foot: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2], long: 0 } as unknown as Piece
      piece.root = piece
      pieces.push(piece)
      first = i + 1
    }
  }

  // A strap of bladderwrack is three corners wide and four long, and the next two of its frond begin at the very middle of its end.
  const straps = pieces.filter(p => p.last - p.first === 11), cell = .001, ends = new Map<number, Piece[]>()
  const key = (x: number, z: number) => x * 100000 + z
  for (const strap of straps) {
    const [x, , z] = at(strap.patch, strap.last - 1), name = key(Math.round(x / cell), Math.round(z / cell))
    const here = ends.get(name)
    if (here) here.push(strap)
    else ends.set(name, [strap])
  }
  for (const strap of straps) {
    const [x, y, z] = at(strap.patch, strap.first + 1), i = Math.round(x / cell), k = Math.round(z / cell)
    for (let a = -1; a <= 1 && !strap.on; a++) for (let b = -1; b <= 1 && !strap.on; b++) {
      strap.on = ends.get(key(i + a, k + b))?.find(other => {
        const end = at(other.patch, other.last - 1)
        return other !== strap && Math.hypot(end[0] - x, end[2] - z) < .0003 && Math.abs(end[1] - y) < .01
      })
    }
  }
  // A dome sits on the piece made just before it, or if a patch ends between the two, on the strap that is nearest.
  const near = (blob: Piece, piece: Piece) => {
    const [x, y, z] = at(blob.patch, blob.first)
    return furthest(patches[piece.patch].corners, piece, x, y, z, -1)
  }
  const block = .06, blocks = new Map<number, Piece[]>()
  for (const strap of straps) {
    const name = key(Math.round(strap.foot[0] / block), Math.round(strap.foot[2] / block)), here = blocks.get(name)
    if (here) here.push(strap)
    else blocks.set(name, [strap])
  }
  let before: Piece | undefined
  for (const piece of pieces) {
    if (before?.patch !== piece.patch) before = undefined
    if (!piece.blob) { before = piece; continue }
    if (before && near(piece, before) < .015) { piece.on = before; continue }
    let best = .015
    const i = Math.round(piece.foot[0] / block), k = Math.round(piece.foot[2] / block)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const strap of blocks.get(key(i + a, k + b)) ?? []) {
      const far = near(piece, strap)
      if (far < best) { best = far; piece.on = strap }
    }
  }

  for (const piece of pieces) {
    for (let k = 0; piece.root.on && k < 8; k++) piece.root = piece.root.on
    const { root } = piece, [x, y, z] = root.foot
    root.long = Math.max(root.long, furthest(patches[piece.patch].corners, piece, x, y, z, 1))
  }
  const out = patches.map(({ corners }) => new Int16Array(corners.length / 3 * 4)), whole = 32767, share = whole / rootsReach
  const packed = (away: number) => Math.round(Math.max(-whole, Math.min(whole, away * share)))
  for (const { patch, first, last, root } of pieces) {
    const felt = Math.round(Math.max(.5, Math.min(1, root.long / .15)) * whole), { corners } = patches[patch], to = out[patch], [x, y, z] = root.foot
    for (let i = first; i <= last; i++) {
      to[i * 4] = packed(x - corners[i * 3])
      to[i * 4 + 1] = packed(y - corners[i * 3 + 1])
      to[i * 4 + 2] = packed(z - corners[i * 3 + 2])
      to[i * 4 + 3] = felt
    }
  }
  return out
}
