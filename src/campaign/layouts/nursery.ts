// The Nursery's task on a road of its own (../layouts.ts says what a layout is). Its boss runs on the road of its race.
import { nursery } from '../../nursery/nursery-course.ts'
import { floorRoute } from '../layouts.ts'
import type { Corner, RoomLayouts } from '../layouts.ts'

// ---------------------------------------------------------------- Bubble trouble: a slalom on the open floor round the pouffe
/** The one stretch of floor that the race leaves alone: between the long straight under the window, the hump, the ball pit and the road
 *  to the slide, with the pouffe in the middle of it. The road is taped out like a C round the pouffe: down the gap between the hump and
 *  the pouffe, along under the pouffe to the ball pit's wall and back, up the gap again, and out and home beside the ball pit in two rows
 *  of waves. It is a fifth as long as the race's lap, narrow and never straight for long, so the bubbles (events.ts lays them, this side
 *  then that) come one after another, and there is time to go round again for any that were missed. Nothing in it is near the crib, the
 *  train or the balls. It starts under the pouffe: from there the bubbles begin where the waves do.
 *  `from` is tried by test/campaign-nursery-layouts.test.mjs: it decides which bubble comes in which bend. */
const slalom = { half: 62, from: .41 }
const corners: Corner[] = [
  // In past the train's tunnel, down the gap hard by the blocks at the foot of the hump, and round under the pouffe.
  { x: 330, y: 1195, round: 140 }, { x: 310, y: 960, round: 240 }, { x: 445, y: 740, round: 240 }, { x: 445, y: 134, round: 100 },
  // As far as the ball pit's wall, and back.
  { x: 1050, y: 134, round: 99 }, { x: 1050, y: 330, round: 99 }, { x: 620, y: 330, round: 85 },
  // Up the gap again, round the pouffe's corner, and out towards the ball pit in waves.
  { x: 618, y: 885, round: 130 }, { x: 840, y: 800, round: 130 }, { x: 1040, y: 1060, round: 130 }, { x: 1225, y: 925, round: 130 },
  // Round by the ball pit and home in waves that keep step with those, under the baby monitor.
  { x: 1425, y: 1050, round: 185 }, { x: 1425, y: 1236, round: 185 }, { x: 1240, y: 1150, round: 130 }, { x: 1040, y: 1310, round: 130 }, { x: 840, y: 1050, round: 130 }, { x: 655, y: 1238, round: 130 },
].map(corner => ({ ...corner, z: 0 }))

export const nurseryLayouts: RoomLayouts = {
  task: () => floorRoute(nursery.track, corners, slalom),
}
