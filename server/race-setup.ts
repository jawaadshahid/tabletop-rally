import { isCourseId, defaultCourse } from '../src/courses.ts'
import { maxStartingLives, startingLives, startingLivesFor } from '../src/room-protocol.ts'
import type { RaceSetup } from '../src/room-protocol.ts'

export function resetReadiness(setup: RaceSetup) {
  delete setup.returnedBy
  setup.revision++
  setup.ready = []
}

/** Permanent departure or returning to the default clears the override.
 * Reconnects retain the occupied slot and its allocation. */
export function clearStartingLives(setup: RaceSetup, slot: number) {
  if (!setup.startingLivesBySlot) return
  delete setup.startingLivesBySlot[slot]
  if (!Object.keys(setup.startingLivesBySlot).length) delete setup.startingLivesBySlot
}

// Messages refer to the exact race setup shown when a driver confirmed.
export function applyRaceSetup(setup: RaceSetup, slot: number, command: object, finished = false, slots = [0, 1]) {
  if (!('revision' in command) || command.revision !== setup.revision || !('action' in command)) return false

  if (finished) {
    if (command.action === 'ready' && 'ready' in command && command.ready === false) {
      setup.ready = setup.ready.filter(driver => driver !== slot)
    }
    if (command.action !== 'rematch' || setup.ready.includes(slot)) return false
    setup.ready.push(slot)
    return slots.length >= 2 && slots.every(driver => setup.ready.includes(driver))
  }

  switch (command.action) {
    case 'mode':
      if (slot === 0 && 'mode' in command && (command.mode === 'laps' || command.mode === 'elimination' || command.mode === 'battle' && !setup.computers) &&
          command.mode !== setup.mode) {
        setup.mode = command.mode
        resetReadiness(setup)
      }
      return false
    case 'track':
      if (slot === 0 && 'track' in command && isCourseId(command.track) && command.track !== (setup.track ?? defaultCourse)) {
        setup.track = command.track
        resetReadiness(setup)
      }
      return false
    case 'lives':
      if (slot === 0 && setup.mode !== 'laps' &&
          'driverSlot' in command && typeof command.driverSlot === 'number' && slots.includes(command.driverSlot) &&
          'lives' in command && typeof command.lives === 'number' && Number.isInteger(command.lives) &&
          command.lives >= 1 && command.lives <= maxStartingLives &&
          command.lives !== startingLivesFor(setup, command.driverSlot)) {
        if (command.lives === startingLives) clearStartingLives(setup, command.driverSlot)
        else (setup.startingLivesBySlot ??= {})[command.driverSlot] = command.lives
        resetReadiness(setup)
      }
      return false
    case 'powerUps':
      if (slot === 0 && 'on' in command && typeof command.on === 'boolean' && command.on !== !!setup.powerUps) {
        if (command.on) setup.powerUps = true
        else delete setup.powerUps
        resetReadiness(setup)
      }
      return false
    case 'ready':
      if (slot !== 0 && 'ready' in command && typeof command.ready === 'boolean') {
        setup.ready = setup.ready.filter(readySlot => readySlot !== slot)
        if (command.ready) setup.ready.push(slot)
      }
      return false
    case 'start':
      return slot === 0 && slots.length >= 2 && slots.every(driver => driver === 0 || setup.ready.includes(driver))
    default:
      return false
  }
}
