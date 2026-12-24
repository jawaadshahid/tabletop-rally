// The cat and its ball of yarn. For now it only lies there, in all three of its places at once, for the look of it: nothing
// here touches a car. Its model comes from art/office/build_office_cat.py.
import { office } from './office-course.ts'

const { unitsPerMetre } = office.track
/** Where it plays, in metres on the plan, and which way it faces (degrees): beside the road, always looking at it.
 *  What it lies `under` goes see-through for a car on the floor within `catSeenFrom`, so nobody comes upon it unseen. */
export const catSpots = [
  { name: 'open floor', x: -1.35, y: .28, faces: 90 },
  { name: 'under the gaming side desk', x: 2.34, y: -1.18, faces: 180, under: 'game' },
  { name: 'by the work desk', x: -2.66, y: -1.05, faces: 0 },
].map(({ name, x, y, faces, under }) => ({ name, under, x: x * unitsPerMetre, y: y * unitsPerMetre, heading: faces * Math.PI / 180 }))

export const catSeenFrom = 1.1 * unitsPerMetre

/** What of it touches the floor, for the dark line round its foot: metres ahead and to its right, and half sizes. */
export const catFeet = [
  { x: -.075, y: 0, halfX: .125, halfY: .062, round: .055 },
  { x: -.095, y: -.092, halfX: .062, halfY: .018, round: .017 },
  { x: -.095, y: .092, halfX: .062, halfY: .018, round: .017 },
  { x: .125, y: .048, halfX: .078, halfY: .017, round: .016 },
  { x: .300, y: -.030, halfX: .026, halfY: .026, round: .026 },
]
