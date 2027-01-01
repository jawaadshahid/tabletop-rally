// The front of the crib as a side that lets down, for the campaign: hooked along its foot to the edge of the mattress, and hinged again
// halfway up its bars. Let go, it swings outwards and down, and its upper half folds up behind the lower one on the way, so that it ends up
// hanging flat against the crib between that and the bricks of the road: there is no room there for all of it. Here is only where its
// halves are; nursery-render.ts cuts them out of the crib and draws them. Game units: y is out of the crib, z up.
export const cribGate = {
  /** Where its bars stand, from where to where along the crib, and how far either side of them anything of theirs reaches. */
  y: -671.7, x0: -240, x1: 540, near: 13,
  /** How high the line is that it swings about, a little out from the bars, and where it folds: where the bars are thickest. */
  foot: { y: -663.6, z: 167 }, fold: 250.7, top: 321.6,
  /** Half the thickness of a bar. The rail along its foot is the top one again, this much thinner. */
  bar: 4.7, railMiddle: 314, slim: .55,
  /** It is a hair shorter than the side it is cut from, from the post it ends at: its other end would scrape the slide's wall. */
  post: 523, shorter: .987,
}
const smooth = (k: number) => { const c = Math.max(0, Math.min(1, k)); return c * c * (3 - 2 * c) }
/** Where it is when it has swung this far, rad: 0 is shut and half a turn is all the way down. Each half turns about the point given, by `by`. */
export function gateAt(open: number) {
  const { y, foot, fold } = cribGate
  // Its foot rides up on its hooks so that the fold clears the wall along the road, and then drops into them.
  const home = smooth((open - 2.85) / .26), ride = 20 * smooth((open - 1.5) / .5) * (1 - home), low = { y: foot.y, z: foot.z + ride - 7 * home }
  const cos = Math.cos(open), sin = Math.sin(open), out = y - foot.y, up = fold - foot.z
  return { lower: { ...low, by: open }, upper: { y: low.y + out * cos + up * sin, z: low.z + up * cos - out * sin, by: Math.sin(open) * (1 - .4 * smooth((open - 1.4) / .4)) } }
}
