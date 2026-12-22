import data from '../assets/garage/garage-track.json' with { type: 'json' }
import { defineCourse } from '../route.ts'
import { garageCourse, type GarageTrack } from './garage-physics.ts'

export const track = data as unknown as GarageTrack
const route = garageCourse(track)
export const garageRoomCourse = {
  ...defineCourse({
    id: 'garage', name: 'Garage Shed', setting: 'Workshop', kind: 'wheel',
    backdrop: '#473328', accent: '#ffa914', start: track.start, points: route.points,
    gateSamples: route.gates.map(g => g.sample), widthAt: () => route.halfWidth,
    heightAt: sample => route.pose(sample).z,
  }),
  finishSample: route.finishSample, finish: route.pose(route.finishSample),
  locate(x: number, y: number, z = 0) {
    const { sample, score } = route.locate(x, y, z)
    return { sample, distance: score }
  },
}
