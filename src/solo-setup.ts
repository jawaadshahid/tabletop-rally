// The Solo screen's choices, remembered in this browser so that the next drive is one press away.
import { isCourseId } from './courses.ts'
import type { CourseId } from './courses.ts'
import { maxDrivers } from './room-protocol.ts'
import type { RaceMode, RacePhase } from './room-protocol.ts'

/** A race against computer drivers, with nobody else in it. */
export interface SoloRace { opponents: number; mode: RaceMode; powerUps: boolean }
/** With no opponents it is a drive for the best lap, and the mode and power-ups wait for the next race. */
export interface SoloSetup extends SoloRace { track?: CourseId }

/** Nobody takes a solo race back to its lobby: Change setup leaves the room. So a race that turns up there again is a new room, which the
 *  server opened on reconnecting because it no longer had the old one. A deploy restarts the server, and a long drop loses the place. */
export const soloRaceDropped = (before: RacePhase | undefined, now: RacePhase | undefined) =>
  now === 'practice' && before !== undefined && before !== 'practice'

const stored = 'tabletop-rally:solo-setup'
export const isOpponents = (count: unknown): count is number =>
  typeof count === 'number' && Number.isInteger(count) && count >= 0 && count < maxDrivers

/** What was saved, with the usual choice in place of anything missing or not understood. */
export function readSoloSetup(saved: string | null): SoloSetup {
  let from: Record<string, unknown> = {}
  try { from = Object(JSON.parse(saved ?? '{}')) } catch { /* Not ours: start afresh. */ }
  return {
    ...(isCourseId(from.track) && { track: from.track }),
    opponents: isOpponents(from.opponents) ? from.opponents : 0,
    mode: from.mode === 'elimination' ? 'elimination' : 'laps',
    powerUps: from.powerUps !== false,
  }
}

export function savedSoloSetup() {
  try { return readSoloSetup(localStorage.getItem(stored)) } catch { return readSoloSetup(null) }
}

export function saveSoloSetup(setup: SoloSetup) {
  try { localStorage.setItem(stored, JSON.stringify(setup)) } catch { /* Not remembered, still driven. */ }
}
