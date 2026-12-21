import type { LabCar } from './desk-drop-lab-physics.ts'

export const playtestPath = '/ws/desk-drop-playtest'
export const playtestRoomPattern = /^[a-f0-9]{16}$/
export const playtestSnapshotMs = 1000 / 30

export type PropPose = [number, number, number, number, number, number, number]
export type BoxCarPose = [number, number, number, number, number, number, LabCar['phase'], number?, number?]
export type PlaytestFrame = {
  sequence: number
  reset: number
  slot: number
  cars: [BoxCarPose | null, BoxCarPose | null]
  book: PropPose
}
