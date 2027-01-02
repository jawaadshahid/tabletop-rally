// How much of the sun reaches a board that an event lays in a room (road-view.ts). The room's own floor has soft shadows, baked into it with
// a sun as wide as this; anything laid later would have the room's shadow cast on it as it is drawn, hard-edged and nearly black, and where a
// board lies in the shade of something that is out of the picture that looks like a hole in it. So the shade of what stands still is worked
// out here, once, at each corner of the board.
import { Vec3 } from 'playcanvas'
import type { AppBase, Entity, RenderComponent } from 'playcanvas'

/** The rooms whose events' boards are shaded like this, and how: what shows of a board's colour where the sun does not reach it, and what the
 *  sun adds to that, red, green and blue, so that a board is as its room's own floor is, in the shade and out of it. */
export const roomShade: Partial<Record<string, { inShade: [number, number, number]; inSun: [number, number, number] }>> = {
  kitchen: { inShade: [.66, .66, .61], inSun: [.85, .82, .81] },
  nursery: { inShade: [.7, .72, .7], inSun: [.72, .72, .72] },
  desk: { inShade: [.86, .88, .96], inSun: [.72, .72, .74] },
}

/** How wide the sun is, as an angle: SUN_WIDE in art/office/build_office_art.py. And how many places on it are looked for. */
const wide = 2.4 * Math.PI / 180, rays = 24
/** Looks at places over a disc, evenly. */
const disc = Array.from({ length: rays }, (_, i) => { const r = Math.sqrt((i + .5) / rays) * wide / 2, a = i * 2.39996; return [r * Math.cos(a), r * Math.sin(a)] })

/** Looks at what stands still in the room as the sun sees it, once, and gives back what says how much of the sun reaches each of some places,
 *  0 to 1: they are x, up and z one after another, in the scene's metres. */
export function sunPast(app: AppBase): (spots: readonly number[]) => number[] {
  const room = app.root.findByName('Room shadows') as Entity | null, sun = app.root.findByName('Sun on what moves')
  const walls = !sun ? [] : ((room?.findComponents('render') ?? []) as RenderComponent[]).flatMap(render => render.meshInstances ?? []).map(({ mesh }) => { const at: number[] = []; mesh!.getPositions(at); return at })
  // `near` is the way to it, and the other two are at right angles to that.
  const near = sun?.up.clone() ?? Vec3.UP, across = new Vec3().cross(near, Vec3.RIGHT).normalize(), ways = [across, new Vec3().cross(across, near), near]
  const seen = (at: ArrayLike<number>) => {
    const from = new Float64Array(at.length)
    for (let k = 0; k < 3; k++) { const { x, y, z } = ways[k]; for (let i = 0; i < at.length; i += 3) from[i + k] = at[i] * x + at[i + 1] * y + at[i + 2] * z }
    return from
  }
  const all = walls.map(seen), known: { spots: readonly number[]; reached: number[] }[] = []
  return spots => {
    // Another go at an event lays the same boards again: nobody waits for what has been worked out.
    const before = known.find(each => each.spots.length === spots.length && each.spots.every((v, i) => v === spots[i]))
    if (before) return before.reached
    const own = seen(spots), count = spots.length / 3, reached = Array<number>(count)
    // Only what is towards the sun from some of the places can be in the way: as far to the side as the sun is wide, seen from there.
    let [x0, x1, y0, y1, low] = [Infinity, -Infinity, Infinity, -Infinity, Infinity]
    for (let i = 0; i < own.length; i += 3) { x0 = Math.min(x0, own[i]); x1 = Math.max(x1, own[i]); y0 = Math.min(y0, own[i + 1]); y1 = Math.max(y1, own[i + 1]); low = Math.min(low, own[i + 2]) }
    const faces: number[] = []
    for (const at of all) for (let i = 0; i < at.length; i += 9) {
      const high = Math.max(at[i + 2], at[i + 5], at[i + 8]), slack = (high - low) * wide / 2
      if (high > low && Math.max(at[i], at[i + 3], at[i + 6]) > x0 - slack && Math.min(at[i], at[i + 3], at[i + 6]) < x1 + slack && Math.max(at[i + 1], at[i + 4], at[i + 7]) > y0 - slack && Math.min(at[i + 1], at[i + 4], at[i + 7]) < y1 + slack) for (let k = 0; k < 9; k++) faces.push(at[i + k])
    }
    for (let i = 0; i < count; i++) {
      // Nearer than this is what the board itself lies on.
      const x = own[3 * i], y = own[3 * i + 1], z = own[3 * i + 2], clear = z + .012, open = new Set(disc.keys())
      for (let f = 0; f < faces.length; f += 9) {
        const ax = faces[f], ay = faces[f + 1], az = faces[f + 2], bx = faces[f + 3], by = faces[f + 4], bz = faces[f + 5], cx = faces[f + 6], cy = faces[f + 7], cz = faces[f + 8]
        const high = Math.max(az, bz, cz), slack = (high - z) * wide / 2
        if (high < clear || Math.max(ax, bx, cx) < x - slack || Math.min(ax, bx, cx) > x + slack || Math.max(ay, by, cy) < y - slack || Math.min(ay, by, cy) > y + slack) continue
        for (const k of open) {
          // Looking at this place on the sun, each corner is that much further aside the further off it is.
          const [dx, dy] = disc[k], px = ax - x - dx * (az - z), py = ay - y - dy * (az - z), qx = bx - x - dx * (bz - z), qy = by - y - dy * (bz - z), rx = cx - x - dx * (cz - z), ry = cy - y - dy * (cz - z)
          const a = qx * ry - qy * rx, b = rx * py - ry * px, c = px * qy - py * qx, sum = a + b + c
          if (sum && a * sum >= 0 && b * sum >= 0 && c * sum >= 0 && (a * az + b * bz + c * cz) / sum >= clear) open.delete(k)
        }
        if (!open.size) break
      }
      reached[i] = open.size / rays
    }
    known.push({ spots: [...spots], reached })
    return reached
  }
}
