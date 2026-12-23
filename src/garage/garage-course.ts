import data from '../assets/garage/garage-track.json' with { type: 'json' }
import { defineCourse } from '../route.ts'
import { floorLevel, garageCourse, trackArea, type GarageTrack } from './garage-physics.ts'

export const track = data as unknown as GarageTrack
const route = garageCourse(track), withinTrack = trackArea(track)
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
  // The floor is far wider than the road in places. A car jumping off it (the gym's jump goes 51 high) counts as still on it.
  allows({ x, y, z = 0, phase }: { x: number; y: number; z?: number; phase?: string }) {
    const height = phase === 'jump' && z < 60 ? 0 : z
    return withinTrack(x, y) && floorLevel(route, height, route.locate(x, y, height).sample)
  },
}
