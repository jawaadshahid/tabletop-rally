// The Kitchen's task and boss on roads of their own (../layouts.ts says what a layout is). Both are on the floor, on the side of the
// room that the race only crosses: its lap is up on the worktops and the table. Nothing is modelled: tape, a start line and two rulers.
// The task runs on its road. The boss's is laid and tested, and waits for a rule: see `dinnerFloor`.
import type { GarageCollider } from '../../garage/garage-physics.ts'
import { kitchen } from '../../kitchen/kitchen-course.ts'
import { floorRoute } from '../layouts.ts'
import type { Corner, Layout, RoomLayouts } from '../layouts.ts'
import type { Thing } from '../rules.ts'

const { track } = kitchen
const on = (list: [x: number, y: number, round: number][]): Corner[] => list.map(([x, y, round]) => ({ x, y, z: 0, round }))

// ---------------------------------------------------------------- special delivery: the egg's round of the floor
/** The way under the open drawer, between the table's legs: one lane each way, `lanes` their middles, with rulers on edge between them. */
export const underDrawer = { lanes: [-105, 45], fence: -30, from: -24, to: 296, high: 22, thick: 4 }
/** Where the egg goes: from beside the one that was dropped in the aisle, along the fronts of the cupboards under the hob, up the room and
 *  under the drawer to the floor in front of the dishwasher, round the foot of the ironing board and back under the drawer the other way,
 *  round the end of the toys that line the aisle, and round to the dropped egg again. Half a car's road and no more: 55 either side. */
const eggRound = { half: 55, corners: on([
  // Along the cupboards and up across the aisle, to the table's leaf.
  [272.5, -880, 112.5], [1200, -880, 110], [1200, -110, 110],
  // Under the drawer, going up the room.
  [underDrawer.lanes[1], -110, 90], [underDrawer.lanes[1], 385, 100],
  // In front of the dishwasher: along the leaf, round by the chair, and back beside the ironing board.
  [1370, 385, 120], [735, 860, 150],
  // Down past the table's leg and under the drawer again, the other way.
  [underDrawer.lanes[0], 860, 100], [underDrawer.lanes[0], -370, 100],
  // Round the last of the toys along the aisle, and back down it as far as the dropped egg. The turn there is on dry floor, beside the
  // white of it, and the whole eggs that lie about are outside the tape.
  [672.5, -370, 142.5], [672.5, -655, 142.5], [272.5, -655, 112.5]]) }

function eggRun(): Layout {
  const { fence, from, to, high, thick } = underDrawer, long = (to - from) / 2
  // Two rulers end to end: nobody meets themselves coming back.
  const rulers = [from + long / 2, to - long / 2].map(y => ({ x: fence, y, halfX: long / 2, halfY: thick, heading: Math.PI / 2 }))
  const colliders: GarageCollider[] = rulers.map(ruler => ({ name: 'Edge block', ...ruler, z0: 0, z1: high }))
  const more: Thing[] = rulers.map(({ x, y, halfX, halfY, heading }) => ({ kind: 'ruler', x, y, z: high / 2, heading, size: [halfX * 2, halfY * 2, high] }))
  // It sets off along the cupboards, with the dropped egg just behind it and the whole of their fronts ahead.
  return floorRoute(track, eggRound.corners, { half: eggRound.half, from: .04, more, colliders })
}

// ---------------------------------------------------------------- dinner rush: the floor in front of the dishwasher
/** The open floor between the table's leaf, the ironing board and the tape of the race, where the plates come out: one wide ring round it,
 *  with as much room across the road as a plate takes, twice over, and nothing else on it.
 *  It is not in `kitchenLayouts` yet. A lap of it is a ninth of the race's, and dinner rush is two laps (`rush.laps` in ../crockery.ts):
 *  that is over in twenty seconds, with eight or nine things thrown. At six laps it is the fight it was on the race's road, in a third of the time. */
const service = { half: 120, corners: on([[-30, 385, 150], [1334, 385, 150], [760, 815, 190], [-30, 815, 150]]) }
const dinnerFloor = (): Layout => floorRoute(track, service.corners, { half: service.half, from: .15 })

export const kitchenFloors = { eggRun, dinnerFloor }
export const kitchenLayouts: RoomLayouts = { task: eggRun, boss: dinnerFloor }
