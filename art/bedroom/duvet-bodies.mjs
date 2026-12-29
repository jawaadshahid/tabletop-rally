// Writes the sleeper's body in each way they lie, for the cloth to be laid over: node art/bedroom/duvet-bodies.mjs, then art/bedroom/duvet_sim.py.
import { writeFileSync } from 'node:fs'
import { bedroom } from '../../src/bedroom/bedroom-course.ts'
import { armAt } from '../../src/bedroom/hazards.ts'
import { bodyOf, bustOf, duvetSlides } from '../../src/bedroom/sleeper.ts'

const { sleeper, bed } = bedroom.hazards, poses = []
// On their back with the duvet down and pulled up, the same with a knee raised, and on either side.
for (const [name, side, knee] of [['back', 0, 0], ['knee', 0, 1], ['left', -1, 0], ['right', 1, 0]]) for (const up of [0, 1]) {
  // Their left arm is where the game lays it, bent as its two bones bend: a moment when no alarm is ringing.
  const limbs = bodyOf(sleeper, { side, knee }), arm = armAt(bedroom.hazards, 0, 12, side), low = p => p.z - bed.z
  limbs[5] = { ax: arm.shoulder.x, ay: arm.shoulder.y, az: low(arm.shoulder), bx: arm.elbow.x, by: arm.elbow.y, bz: low(arm.elbow), r: 30 }
  limbs[6] = { ax: arm.elbow.x, ay: arm.elbow.y, az: low(arm.elbow), bx: arm.hand.x, by: arm.hand.y, bz: low(arm.hand), r: 24 }
  poses.push({ name: name + up, side, knee, up, hem: sleeper.hem[0] + (sleeper.hem[1] - sleeper.hem[0]) * up, across: side * duvetSlides.across, limbs: [...limbs, ...bustOf(sleeper, { side })] })
}
writeFileSync(new URL('duvet-bodies.json', import.meta.url), JSON.stringify({ bed, poses }) + '\n')
console.log(poses.length, 'ways of lying')
