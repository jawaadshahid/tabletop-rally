import assert from 'node:assert/strict'
import test from 'node:test'
import { advanceLap } from '../server/laps.ts'
import { courses } from '../src/courses.ts'

for(const course of Object.values(courses)){
  test(course.name + ' counts repeated laps with ordered gates',()=>{
    const state={laps:0,nextGate:0}
    for(let lap=1;lap<=3;lap++){
      for(let i=0;i<course.points.length;i++) {
        const sample = (Math.ceil(course.finishSample) + i) % course.points.length
        advanceLap(state,course.pose(sample),course.pose(sample+1),course)
      }
      assert.deepEqual(state,{laps:lap,nextGate:0})
    }
  })
  test(course.name + ' rejects early, backwards and wide gate crossings',()=>{
    const state={laps:0,nextGate:0}
    const gate=course.gateSamples[0]
    advanceLap(state,course.pose(-.01),course.pose(.01),course)
    advanceLap(state,course.pose(gate+.01),course.pose(gate-.01),course)
    advanceLap(state,course.pose(gate-.01,300),course.pose(gate+.01,300),course)
    assert.deepEqual(state,{laps:0,nextGate:0})
  })
}
