import type { RaceSetup } from '../src/room-protocol.ts'

export function resetReadiness(setup: RaceSetup) {
  setup.revision++
  setup.ready = []
}

// Messages refer to the exact race setup shown when a driver confirmed.
export function applyRaceSetup(setup: RaceSetup, slot: number, command: object) {
  if (!('revision' in command) || command.revision !== setup.revision || !('action' in command)) return false

  switch (command.action) {
    case 'mode':
      if ('mode' in command && (command.mode === 'laps' || command.mode === 'elimination') && command.mode !== setup.mode) {
        setup.mode = command.mode
        resetReadiness(setup)
      }
      return false
    case 'ready':
      if ('ready' in command && typeof command.ready === 'boolean') {
        setup.ready = setup.ready.filter(readySlot => readySlot !== slot)
        if (command.ready) setup.ready.push(slot)
      }
      return false
    case 'start':
      return setup.ready.length === 2
    default:
      return false
  }
}
