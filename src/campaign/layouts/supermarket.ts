// The Supermarket's task and boss on roads of their own (../layouts.ts says what a layout is). Both are gangway tape on the shop's floor,
// level all the way: the race keeps its lap over the pallet, the freezers and the checkout. Nothing on the floor crosses from the front
// of the shop to the back but the gap by the fruit and vegetables, so each road goes round whatever stands in its way.
import { supermarket } from '../../supermarket/supermarket-course.ts'
import { floorRoute } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'

const { track } = supermarket
const at = (x: number, y: number, round = 0): Corner => ({ x, y, z: 0, round })

// ---------------------------------------------------------------- the shopping list: in at the door, round the shelves and back
/** Half the road: the list lies up to 52 either side of its middle (events.ts). */
const aisle = 58
/** A shopping trip, in the order the shop is laid out: from the baskets by the way in, up past the drinks pallet on the side the race
 *  leaves alone, along the foot of the shelves to the tins and the bread, round, and back down the same aisle past the cold cabinets,
 *  home by the fruit. The dairy aisle is driven both ways, so two lines of shopping lie side by side in it: whoever weaves from one to
 *  the other on the way out has less to fetch on the way back. Both lines keep clear of the jam, go round the wet floor sign together,
 *  and the one coming back has the edge of the spilt milk in it. */
const shoppingTrip: Corner[] = [
  // Along the front from the door, round short of the baskets, and back to the gap between the drinks pallet and the race's road.
  at(-1924, 1180, 150), at(-1120, 1180, 140), at(-1120, 965, 105), at(-1808, 965, 130),
  // Up to the back aisle and along the shelves' side of it, north of the wet floor sign, south again past the jam.
  at(-1808, -1070, 150), at(-250, -1070, 400), at(130, -1258, 300), at(510, -1258, 300), at(1250, -1040, 500), at(1960, -1040, 200),
  // Round by the bread crates, where the race comes down the end of the shelves.
  at(2245, -790, 100), at(2245, -1315, 110), at(1900, -1315, 200),
  // Back: south of the jam, through the edge of the milk, past the sign on the cabinets' side, and along the freezers.
  at(1620, -1190, 400), at(1250, -1190, 500), at(510, -1397, 300), at(130, -1397, 300), at(-250, -1290, 400),
  // Down past the fruit and vegetables, on the rack's side of the gap.
  at(-1924, -1290, 150),
]
function shoppingList(): Layout {
  return floorRoute(track, shoppingTrip, { half: aisle, from: .028 })
}

// ---------------------------------------------------------------- the runaway trolley: round the front of the shop to the tills
/** Half the road: wide, for tins to land on and be driven round. */
const front = 70
/** How much of a lap from the start it is over (rules.ts runs it for 1.6 laps), and so where the start has to be for it to end at the tills. */
const over = .6
/** It starts at the door, by the sweet machines, with the trolley coming from the baskets behind. Away along the front wall, the longest
 *  straight in the shop; up the far side past the ironing board; back along the tills between the flowers and the mop bucket, and past
 *  the sweets; down between the trolley park and where the shop's other loose trolley rolls, without crossing its way; round the end of
 *  the park, up towards the baskets and across to the door again. The second time round it ends at the tills, with the trolley park
 *  straight ahead. The corners are listed from the one by the flowers. */
const lapOfTheFront: Corner[] = [
  at(1930, 741, 130), at(520, 741, 300), at(150, 610, 300), at(-215, 610, 115), at(-215, 1465, 110), at(-700, 1465, 120), at(-700, 1000, 125),
  at(-1950, 1000, 210), at(-1950, 1790, 200), at(1930, 1790, 200),
]
/** Where along the tills it ends, as a share of the lap from its first corner. */
const tills = .105
function trolleyRun(): Layout {
  const laid = floorRoute(track, lapOfTheFront, { half: front, from: (tills + 1 - over) % 1 })
  // A line across the road where it ends, as there is one where it starts.
  const { points } = laid.track, n = points.length, end = Math.round(tills * n) % n, here = points[end], next = points[(end + 1) % n]
  laid.things.push({ kind: 'grid', x: here[0], y: here[1], z: here[2] + .8, heading: Math.atan2(next[1] - here[1], next[0] - here[0]) + Math.PI / 2, size: [front * 2, 9, .8] })
  return laid
}

export const supermarketLayouts: RoomLayouts = { task: shoppingList, boss: trolleyRun }
