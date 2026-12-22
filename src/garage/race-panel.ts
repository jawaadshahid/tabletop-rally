// A shared garage's lobby card and its race results. The lobby is small enough to drive around behind.
import type { RoomUpdate } from '../online-room.ts'
import { driverNameLimit, parseDriverName, raceLaps, startingLives } from '../room-protocol.ts'
import type { PlayerState, RaceMode, RaceSetupCommand } from '../room-protocol.ts'
import type { GarageCarModel } from './cars.ts'

const nameKey = 'tabletop-rally:garage-name'
const eliminationRule = 'Everyone shares one view. Crash or get left behind and you lose one of ' + startingLives + ' lives.'
export const places = ['1st', '2nd', '3rd', '4th']

/** The name typed last time, if any. */
export function savedName() {
  try { return parseDriverName(localStorage.getItem(nameKey)) ?? '' } catch { return '' }
}

export function lapClock(seconds: number, digits = 1) {
  const unit = 10 ** digits, whole = Math.floor(seconds * unit + 1e-6)
  return Math.floor(whole / unit / 60) + ':' + String(Math.floor(whole / unit) % 60).padStart(2, '0') + '.' + String(whole % unit).padStart(digits, '0')
}

export function racePanel(carOf: (slot: number) => GarageCarModel, act: { send(command: RaceSetupCommand): void; rename(name: string): void; invite(): void }) {
  const panel = document.querySelector<HTMLElement>('#race-panel')!
  const title = panel.querySelector('h2')!, list = panel.querySelector('ol')!, note = panel.querySelector('p')!
  const main = panel.querySelector<HTMLButtonElement>('#race-main')!
  const lobby = panel.querySelector<HTMLButtonElement>('#race-lobby')!
  const name = panel.querySelector<HTMLInputElement>('#race-name')!
  const page = document.querySelector('main')!, upright = matchMedia('(pointer: coarse) and (orientation: portrait)')
  name.maxLength = driverNameLimit
  name.value = savedName()
  function rename() {
    const wanted = parseDriverName(name.value)
    // There is no taking a name back, so an empty box returns to the last one.
    if (!wanted) { name.value = savedName(); return }
    try { localStorage.setItem(nameKey, wanted) } catch { /* It still counts for this garage. */ }
    act.rename(wanted)
  }
  name.addEventListener('change', rename)
  name.addEventListener('keydown', event => { if (event.key === 'Enter') name.blur() })

  const modes = panel.querySelector<HTMLElement>('.race-modes')!, kinds = modes.querySelectorAll<HTMLButtonElement>('button')
  for (const kind of kinds) kind.addEventListener('click', () => { kind.blur(); act.send({ action: 'mode', mode: kind.dataset.mode as RaceMode }) })

  let press = () => {}
  main.addEventListener('click', () => {
    main.blur()   // or Space and Enter would press it again while driving
    press()
  })
  lobby.addEventListener('click', () => { lobby.blur(); act.send({ action: 'lobby' }) })

  let shown = ''
  upright.addEventListener('change', () => { shown = '' })
  return ({ snapshot, slot, reconnecting }: RoomUpdate) => {
    const phase = snapshot?.race.phase, results = phase === 'finished'
    const open = !!snapshot && slot !== undefined && (phase === 'practice' || results)
    if (panel.hidden === open) {
      panel.hidden = !open
      page.classList.toggle('in-lobby', open)
      if (!open) name.blur()
    }
    if (!open || !snapshot || slot === undefined) { shown = ''; return }
    const { setup, order, interrupted } = snapshot.race, elimination = setup.mode === 'elimination'
    const times = new Map(snapshot.garage?.times)
    const drivers = [...snapshot.players].sort((a, b) => results ? order.indexOf(a.slot) - order.indexOf(b.slot) : a.slot - b.slot)
    const key = JSON.stringify([results, setup, interrupted, reconnecting, [...times], drivers.map(({ slot, name, reconnecting }) => [slot, name, reconnecting, carOf(slot).id])])
    if (key === shown) return
    shown = key

    const called = (player?: PlayerState) => player?.name ?? 'Driver ' + ((player?.slot ?? 0) + 1)
    const ready = (player: PlayerState) => setup.ready.includes(player.slot)
    panel.classList.toggle('results', results)
    lobby.hidden = !results
    lobby.disabled = !!reconnecting
    title.textContent = results ? order[0] === slot ? 'You win!' : called(drivers[0]) + ' wins!' : elimination ? 'Elimination' : raceLaps + '-lap race'
    // The host's two buttons take the title's place in the lobby.
    modes.hidden = results || slot !== 0
    title.hidden = !modes.hidden
    for (const kind of kinds) {
      kind.setAttribute('aria-pressed', String(kind.dataset.mode === setup.mode))
      kind.disabled = !!reconnecting
    }
    list.replaceChildren(...drivers.map((player, i) => {
      const row = document.createElement('li'), car = document.createElement('img'), who = document.createElement('bdi'), detail = document.createElement('span')
      car.src = carOf(player.slot).picture
      car.alt = carOf(player.slot).name
      who.textContent = called(player)
      if (player.slot === slot) row.className = 'you'
      const time = times.get(player.slot)
      detail.textContent = player.reconnecting ? 'Reconnecting…' : results ? time === undefined || elimination ? '' : lapClock(time, 2)
        : player.slot === 0 ? 'Host' : ready(player) ? 'Ready' : 'Not ready'
      detail.classList.toggle('ready', !results && ready(player))
      if (results) {
        const place = document.createElement('strong')
        place.textContent = places[i]
        row.append(place)
      }
      row.append(car, who, detail)
      return row
    }))

    const others = drivers.filter(player => player.slot !== slot), mine = setup.ready.includes(slot)
    const waiting = others.filter(player => !ready(player) && (results || player.slot !== 0))
    const names = waiting.length === 1 ? called(waiting[0]) : waiting.length + ' drivers'
    const away = drivers.some(player => player.reconnecting)
    let label = '', text = '', enabled = !reconnecting && !away
    if (!others.length) {
      label = 'Invite a friend'
      text = interrupted ? 'The race stopped because everyone else left.' : results ? 'Everyone else has left.' : 'A race needs at least two drivers.'
      enabled = !reconnecting
      press = act.invite
    } else if (results) {
      label = mine ? 'Waiting for ' + names : 'Race again'
      const keen = others.find(ready)
      text = !mine && keen ? called(keen) + ' wants to race again.' : ''
      enabled &&= !mine
      press = () => act.send({ action: 'rematch' })
    } else if (slot === 0) {
      label = 'Start race'
      text = waiting.length ? 'Waiting for ' + names + ' to be ready.' : 'Everyone is ready.'
      enabled &&= !waiting.length
      press = () => act.send({ action: 'start' })
    } else {
      label = mine ? 'Not ready after all' : 'I’m ready'
      text = !drivers.some(player => player.slot === 0) ? 'The host has left. Open a new garage to race.'
        : mine ? 'Waiting for ' + called(drivers[0]) + ' to start the race.' : ''
      enabled = !reconnecting
      press = () => act.send({ action: 'ready', ready: !mine })
    }
    if (away) text = 'Waiting for a driver to reconnect.'
    else if (interrupted && others.length && !setup.ready.length) text = 'The race stopped because a driver left.'
    main.textContent = label
    main.disabled = !enabled
    main.classList.toggle('quiet', mine && !results)
    note.textContent = !results && elimination && !away ? eliminationRule + (upright.matches ? ' Turn your phone sideways for a bigger picture. ' : ' ') + text : text
  }
}
