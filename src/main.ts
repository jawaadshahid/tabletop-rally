import { battleScreen } from './battle-screen.ts'
import { countdownAudio, driveAudio, roomAudio, soundReady, stopDriving, enableAudio, setMap, setMix, setScene, setVoice, trySong } from './audio.ts'
import { setupLocalSave } from './local-save.ts'
import { browserOnly, forgetPick, chooseModel, driver, mix, settings } from './profile.ts'
import { saveCar, savedCar } from './garage/car-menu.ts'
import { garageCars } from './garage/cars.ts'
import { courseMap } from './garage/course-map.ts'
import { inviteUrl, newRoomUrl, opensMenu, soloRaceIn, soloRaceUrl, soloTrack } from './launch.ts'
import { soloRaceDropped, savedSoloSetup, saveSoloSetup } from './solo-setup.ts'
import { chooseCar, chooseTrack, closeTracks, fromGame, mainMenu, menuOpen, relabel, segments, settingsTab, showCar, showCarCard } from './menus.ts'
import { courses, defaultCourse, isCourseId } from './courses.ts'
import type { Course } from './courses.ts'
import type { Controls, DigitalControl } from './driving.ts'
import { carrying } from './carrying.ts'
import { unpackLoads } from './power-ups.ts'
import type { CarriedKind } from './power-ups.ts'
import { bindDrivingButtons } from './driving-buttons.ts'
import { bindDriveStick, saveSteering, savedSteering } from './drive-stick.ts'
import { bestLaps, lapWatch, layoutOf } from './best-laps.ts'
import { firstDriveHints } from './first-drive-hints.ts'
import { OnlineRoom } from './online-room.ts'
import { RoomVoice } from './room-voice.ts'
import type { RoomUpdate } from './online-room.ts'
import type { RaceSetupCommand } from './room-protocol.ts'
import { driverNameLimit, heldInRoom, isDriverOut, parseDriverName, raceLaps, startingLivesFor, maxStartingLives, maxDrivers, roomCodePattern } from './room-protocol.ts'
import './style.css'
import './garage/garage-ui.css'
import './menus.css'
import './hint-cues.css'
import type { garageRoomRenderer } from './garage/garage-room-render.ts'
import { deskSharedView, fitSharedView } from './track-camera.ts'
import type { SharedView } from './track-camera.ts'
import { finishLoading, loadingFailed, loadingStage, loadingTrack, navigateTo, startupError, waitForStart } from './loading-screen.ts'
import { applyPracticeDefaults, practiceJitter, practiceRtt } from './solo-network.ts'
import { presentWin } from './race-celebration.ts'
import './idle-pace.ts'

const carColours = ['#65c7ff', '#ffa948', '#a9ce64', '#ac9bee']
const pageUrl = new URL(location.href)
if (pageUrl.searchParams.get('hitches') === '1') void import('./hitches.ts')
if (import.meta.env.DEV && import.meta.env.MODE === 'network') {
  applyPracticeDefaults(pageUrl)
  if (pageUrl.href !== location.href) history.replaceState(history.state, '', pageUrl)
}
const online = location.protocol === 'http:' || location.protocol === 'https:'
const invited = online ? pageUrl.searchParams.get('room') : null
const roomCode = invited !== null && roomCodePattern.test(invited) ? invited : null
/** Racing computer drivers alone. The room it takes is never shown: no lobby, invite or voice chat. */
const soloRace = roomCode ? soloRaceIn(pageUrl) : undefined
const battleLag = import.meta.env.DEV && pageUrl.searchParams.get('battleLag') === '1'
const jitter = practiceJitter(pageUrl, import.meta.env.DEV)
const rtt = practiceRtt(pageUrl, import.meta.env.DEV)
const atMenu = !roomCode && rtt === undefined && opensMenu(pageUrl)
const roomStatus = document.querySelector<HTMLElement>('#room-status')!
const drivers = document.querySelector<HTMLUListElement>('#drivers')!
const driverPrompt = document.querySelector<HTMLDialogElement>('#driver-prompt')!
const createRoom = document.querySelector<HTMLButtonElement>('#create-room')!
const shareButton = document.querySelector<HTMLButtonElement>('#share-room')!
const shareOptions = document.querySelector<HTMLElement>('#share-options')!
const gameShell = document.querySelector<HTMLElement>('main')!
const gameArea = document.querySelector<HTMLElement>('#game')!
const connectionNotice = document.createElement('div')
connectionNotice.className = 'connection-notice'
connectionNotice.setAttribute('role', 'status')
gameShell.append(connectionNotice)

const gameplayViewport = () => ({ width: gameArea.clientWidth, height: gameArea.clientHeight })
const startRace = document.querySelector<HTMLButtonElement>('#start-race')!
const lobbyTrack = document.querySelector<HTMLButtonElement>('#lobby-track')!
const lobbyModes = document.querySelector<HTMLElement>('#lobby-modes')!
const lobbyPowerUps = document.querySelector<HTMLElement>('#lobby-power-ups')!, powerUpsLabel = document.querySelector<HTMLElement>('#lobby-power-ups-label')!
const powerUpsRule = document.querySelector<HTMLElement>('#power-ups-rule')!
const lobbyComputers = document.querySelector<HTMLElement>('#lobby-computers')!, computersLabel = document.querySelector<HTMLElement>('#lobby-computers-label')!
const lobbyActions = document.querySelector<HTMLElement>('#lobby-actions')!
const driversHeading = document.querySelector<HTMLElement>('#drivers-heading')!
let expectedSetupRevision: number | undefined
/** The setup a solo race was last asked to start with, so that it is asked once. */
let soloStarted: number | undefined
/** The server no longer has the race this driver was in. */
let soloDropped = false
const soloCourse = roomCode && !soloRace ? defaultCourse : soloTrack(pageUrl.searchParams.get('track'))
if (!roomCode) gameArea.setAttribute('aria-label', courses[soloCourse].name + ' circuit')
const leaveRoom = document.querySelector<HTMLAnchorElement>('#leave-room')!
const leaveRace = document.querySelector<HTMLButtonElement>('#leave-race')!
const leavePrompt = document.querySelector<HTMLDialogElement>('#leave-race-prompt')!
const hud = document.querySelector<HTMLElement>('#room-hud')!
const setupNote = document.querySelector<HTMLElement>('#setup-note')!
let modeChanged = false
let room: OnlineRoom | undefined
let gridLocked = !!roomCode
let lastRoster = ''
let lastRoomUpdate: RoomUpdate = {}
const voiceButton = document.querySelector<HTMLButtonElement>('#voice-open')!
const voiceDialog = document.querySelector<HTMLDialogElement>('#voice-dialog')!
const roomVoice = new RoomVoice(voiceDialog, voiceButton, request => room?.sendVoice(request) ?? false,
  slot => lastRoomUpdate.snapshot?.players.find(player => player.slot === slot)?.name ?? `Driver ${slot + 1}`, setVoice)
voiceButton.addEventListener('click', () => clearControls())
let identifyUntil = 0
const raceSetupPanel = document.querySelector<HTMLElement>('#race-setup')!
const readyButton = document.querySelector<HTMLButtonElement>('#confirm-ready')!
const eliminationFrame = document.querySelector<HTMLElement>('#elimination-frame')!

const panelTitle = document.querySelector<HTMLElement>('#panel-title')!
const raceTools = document.querySelector<HTMLElement>('#race-tools')!
const lobbyHeading = document.querySelector<HTMLElement>('.lobby-heading')!
const lobbyTools = document.querySelector<HTMLElement>('#lobby-tools')!
const modeRule = document.querySelector<HTMLElement>('#mode-rule')!
const backLobby = document.querySelector<HTMLButtonElement>('#back-lobby')!
const resultActions = document.querySelector<HTMLElement>('#result-actions')!
const shareMetrics = document.querySelector<HTMLButtonElement>('#share-metrics')!
const metricsFeedback = document.querySelector<HTMLElement>('#metrics-feedback')!

const battle = battleScreen(gameArea, carColours, (round, seq, target) => room?.fire(round, seq, target))
const modeNames = { battle: 'Battle', laps: 'Lap Race', elimination: 'Elimination' }
const modeRules = { battle: 'Ball Pit Brawl for 2 to 4 human drivers. Collect items and be the last car standing. Fire with F or tap the item.', laps: 'Three laps. Each driver has their own camera.', elimination: 'Last driver standing. Shared camera.' }

function changeSetup(command: RaceSetupCommand) {
  const setup = lastRoomUpdate.snapshot?.race.setup
  if (!setup || expectedSetupRevision !== undefined) return
  expectedSetupRevision = setup.revision
  room?.updateRaceSetup(setup.revision, command)
}

// Only the chosen track is loaded. Wait for its expensive first draw before offering Ready up.
const roomTracks = new Map<Course['id'], 'drawn' | 'failed'>()
function renderRaceSetup({ snapshot, slot, reconnecting }: RoomUpdate) {
  const idle = snapshot?.race.phase === 'practice' || snapshot?.race.phase === 'finished'
  lobbyActions.hidden = !idle || slot === undefined
  if (!snapshot || slot === undefined || !idle) {
    raceSetupPanel.hidden = true
    readyButton.hidden = true
    return undefined
  }
  const { setup } = snapshot.race
  const localReady = setup.ready.includes(slot)

  if (expectedSetupRevision !== undefined && expectedSetupRevision !== setup.revision) expectedSetupRevision = undefined
  const finished = snapshot.race.phase === 'finished'
  const host = slot === 0
  const driverAway = snapshot.players.some(player => player.reconnecting)
  readyButton.hidden = host || finished || snapshot.players.length < 2
  const trackState = roomTracks.get(setup.track ?? defaultCourse)
  const loading = setup.mode !== 'battle' && trackState !== 'drawn'
  const trackLabel = trackState === 'failed' ? 'Track unavailable' : 'Loading track…'
  readyButton.disabled = !!reconnecting || (loading && !localReady)
  if (readyButton.getAttribute('aria-pressed') !== String(localReady)) {
    readyButton.setAttribute('aria-pressed', String(localReady))
  }
  relabel(readyButton, localReady ? 'Cancel ready' : loading ? trackLabel : 'Ready up')
  raceSetupPanel.hidden = finished || !!soloRace
  const busy = !!reconnecting || expectedSetupRevision !== undefined
  const selectedTrack = courses[setup.track ?? defaultCourse]
  const brawl = setup.mode === 'battle'
  lobbyModes.querySelector<HTMLButtonElement>('[data-mode=battle]')!.hidden = !snapshot.battleAvailable || !!setup.computers
  lobbyTrack.disabled = brawl || !host || busy
  lobbyTrack.querySelector<HTMLElement>('.room-art')!.dataset.track = brawl ? 'nursery' : selectedTrack.id
  document.querySelector('#lobby-mode-name')!.textContent = modeNames[setup.mode]
  document.querySelector('#lobby-track-name')!.textContent = brawl ? 'Ball Pit Brawl' : selectedTrack.name
  document.querySelector('#lobby-track-hint')!.textContent = brawl ? 'Nursery arena' : host ? 'Change track' : 'Chosen by the host'
  lobbyModes.hidden = !host
  segments(lobbyModes, 'mode', setup.mode)
  for (const button of lobbyModes.querySelectorAll('button')) button.disabled = busy
  modeRule.textContent = modeRules[setup.mode]
  // Power-ups: the host switches them, everyone sees which it is.
  lobbyPowerUps.hidden = powerUpsLabel.hidden = brawl || !host
  powerUpsRule.hidden = brawl
  segments(lobbyPowerUps, 'powerUps', setup.powerUps ? 'on' : 'off')
  for (const button of lobbyPowerUps.querySelectorAll('button')) button.disabled = busy
  powerUpsRule.textContent = setup.powerUps ? (host ? '' : 'Power-ups on. ') + 'Drive through one on the road to take it.' : host ? 'No power-ups on the road.' : 'Power-ups off.'
  // How many computer drivers: the host's to choose, up to the places people have left free.
  const computers = setup.computers ?? 0, people = snapshot.players.length - computers
  // Racing them alone is what Solo is for, so the choice waits for a friend. If the friend goes, it stays while any are seated.
  lobbyComputers.hidden = computersLabel.hidden = brawl || !host || (people < 2 && !computers)
  segments(lobbyComputers, 'computers', String(computers))
  for (const button of lobbyComputers.querySelectorAll('button')) button.disabled = busy || people + Number(button.dataset.computers) > maxDrivers
  const allGuestsReady = snapshot.players.length >= 2 &&
    snapshot.players.every(player => player.slot === 0 || setup.ready.includes(player.slot))
  startRace.hidden = finished ? localReady : !host
  startRace.disabled = startRace.hidden || (loading && !soloDropped) || expectedSetupRevision !== undefined || (!finished && !allGuestsReady) || driverAway || !!reconnecting
  const startLabel = soloDropped ? 'Race again' : finished ? soloRace ? 'Race again' : setup.ready.length ? 'Accept rematch' : 'Rematch' : 'Start race'
  relabel(startRace, loading && !soloDropped ? trackLabel : startLabel)
  if (soloRace && !finished) startSoloRace(trackState)
  return setup
}

/** Gives the room what was chosen on the Solo screen and starts as soon as the track is drawn, all behind the loading screen. */
function startSoloRace(track: 'drawn' | 'failed' | undefined) {
  const { snapshot, reconnecting } = lastRoomUpdate
  // The driver was in the middle of a race: say so, and let them choose when the next one starts.
  if (soloDropped) return
  // As on a solo drive: another try may help, unless this browser cannot draw the track at all.
  if (track === 'failed') return document.createElement('canvas').getContext('webgl2') ? loadingFailed() : finishLoading()
  if (!soloRace || !snapshot || reconnecting || expectedSetupRevision !== undefined) return
  const { setup } = snapshot.race
  if (setup.mode !== soloRace.mode) return changeSetup({ action: 'mode', mode: soloRace.mode })
  if (!!setup.powerUps !== soloRace.powerUps) return changeSetup({ action: 'powerUps', on: soloRace.powerUps })
  if (!track || soloStarted === setup.revision) return
  soloStarted = setup.revision
  room?.updateRaceSetup(setup.revision, { action: 'start' })
}

const carIcon = '<svg class="driver-car" viewBox="0 0 40 24" aria-hidden="true">' +
  '<rect x="5" y="1" width="8" height="22" rx="2" fill="#171c1d"/>' +
  '<rect x="26" y="1" width="8" height="22" rx="2" fill="#171c1d"/>' +
  '<rect x="1" y="4" width="38" height="16" rx="5" fill="currentColor"/>' +
  '<rect x="12" y="6" width="15" height="12" rx="3" fill="#26383c"/>' +
  '<path d="M24 7v10" stroke="#83adb2" stroke-width="3"/>' +
  '<path d="M36 7v3m0 4v3" stroke="#ffefb8" stroke-width="2"/></svg>'

function renderRoom(update: RoomUpdate) {
  presentWin(lastRoomUpdate.snapshot, update.snapshot)
  const previous = lastRoomUpdate.snapshot?.race
  const current = update.snapshot?.race
  if (current?.phase === 'countdown' && (previous?.phase !== 'countdown' || previous.countdown !== current.countdown)) countdownAudio(false)
  if (previous?.phase === 'countdown' && current?.phase === 'racing') countdownAudio(true)
  if (!previous || !current || current.phase !== previous.phase) modeChanged = false
  else if (current.setup.mode !== previous.setup.mode) modeChanged = true
  if (soloRace && soloRaceDropped(previous?.phase, current?.phase)) soloDropped = true
  // What was asked of a room before the connection went may never have reached it, or the room may be a new one.
  if (soloRace && update.reconnecting) soloStarted = expectedSetupRevision = undefined
  lastRoomUpdate = update
  const { message, snapshot, slot } = update
  voiceButton.hidden = slot === undefined || !!soloRace
  if (soloRace && (update.closed || (current && current.phase !== 'practice'))) finishLoading()
  const setup = renderRaceSetup(update)
  const sittingOut = !!snapshot?.race.lives && slot !== undefined && isDriverOut(snapshot.race, slot)
  const locked = !!update.reconnecting || snapshot?.race.phase !== 'racing' || sittingOut
  gameShell.classList.toggle('spectating', !!sittingOut)
  if (locked !== gridLocked) {
    gridLocked = locked
    if (locked) clearControls()
  }
  const raceInProgress = snapshot?.race.phase === 'countdown' || snapshot?.race.phase === 'racing'
  if (current?.phase === 'racing' && previous?.phase !== 'racing') identifyUntil = performance.now() + 2200
  if (previous?.phase !== 'countdown' && current?.phase === 'countdown') {
    gameShell.classList.remove('keyboard-help-faded')
  }
  const phase = snapshot?.race.phase
  const finishPosition = slot === undefined ? -1 : snapshot?.race.order.indexOf(slot) ?? -1
  // A race against the AI has no lobby to wait in. While the room is out of reach, the music stays as it was.
  if (phase) setScene(phase === 'finished' ? finishPosition === 0 ? 'win' : 'results' : phase === 'practice' && !soloRace ? 'lobby' : 'race')
  // Changing name, car or track belongs to the lobby. The race may start while one of them is open.
  if (phase !== 'practice' && previous?.phase === 'practice') {
    for (const id of ['track-screen', 'garage-screen']) document.querySelector<HTMLDialogElement>('#' + id)!.close()
  }
  if (room && driverPrompt.open && phase !== 'practice') driverPrompt.close()
  const finished = phase === 'finished'
  const players = snapshot?.players ?? []
  let result = ''
  if (finished) {
    const place = ['1st', '2nd', '3rd', '4th'][finishPosition]
    result = snapshot?.battle && !snapshot.race.order.length ? 'Draw' : snapshot?.battle && finishPosition !== 0 ? 'You were eliminated' : finishPosition === 0 ? 'You won!' : snapshot?.race.mode === 'elimination'
      ? 'You were eliminated' : place ? 'You finished ' + place : 'Race finished'
  }
  const panel = !snapshot || phase === 'practice' || finished
  gameShell.classList.toggle('room-panel-open', panel)
  lobbyHeading.hidden = !panel
  const toolsParent = panel ? lobbyTools : gameShell
  if (raceTools.parentElement !== toolsParent) toolsParent.append(raceTools)
  panelTitle.textContent = finished ? 'Race results' : soloRace ? 'Solo race' : 'Race lobby'
  resultActions.hidden = !finished && !soloRace
  backLobby.disabled = !!update.reconnecting
  shareMetrics.hidden = !finished || !room?.metricsReport
  if (!finished) {
    metricsFeedback.hidden = true
  }
  leaveRoom.hidden = !panel
  leaveRace.hidden = !raceInProgress
  document.querySelector('#leave-race-description')!.textContent = snapshot?.battle
    ? 'Leaving forfeits your lives. Returning to the lobby ends the battle for everyone.'
    : 'Both choices end the race for everyone. Go back to the lobby to keep the group together and change track or mode.'
  if (!raceInProgress && leavePrompt.open) leavePrompt.close('stay')
  hud.classList.toggle('pit-panel', panel)
  hud.classList.toggle('results', finished)
  let note = ''
  if (setup && slot !== undefined) {
    const pending = players.filter(player => !setup.ready.includes(player.slot))
    const returned = players.find(player => player.slot === setup.returnedBy)
    const requester = players.find(player => setup.ready.includes(player.slot))
    if (!update.reconnecting && players.some(player => player.reconnecting)) note = 'Waiting for a driver to reconnect'
    else if (finished && setup.ready.includes(slot)) {
      note = 'Rematch requested · Waiting for ' + (pending.length === 1
        ? pending[0].name ?? 'the other driver' : pending.length + ' drivers')
    } else if (finished && requester) note = (requester.name ?? 'Another driver') + ' wants a rematch'
    else if (!finished && returned && returned.slot !== slot && !setup.ready.length) {
      note = (returned.name ?? 'Another driver') + ' returned to the lobby'
    } else if (!finished && slot === 0 && pending.some(player => player.slot !== 0)) {
      note = 'Waiting for drivers to ready up'
    } else if (!finished && slot !== 0 && setup.ready.includes(slot)) note = 'Waiting for the host to start'
    else if (!finished && modeChanged && slot !== 0) note = 'Mode changed · Ready up again'
  }
  if (setupNote.textContent !== note) setupNote.textContent = note
  setupNote.hidden = !note
  const status = soloRace && update.closed ? 'Lost touch with the race. Check your connection, then reload the page.' : update.reconnecting ? message ?? '' : soloDropped ? 'The connection to this race was lost, most likely because the game was just updated. It can’t be picked up where it left off.' : result || (phase === 'practice' && slot !== 0 && !players.some(player => player.slot === 0) ? 'Waiting for the host to rejoin' : message) || ''
  if (roomStatus.textContent !== status) roomStatus.textContent = status
  const race = snapshot?.race
  const ranked = finished || (phase === 'racing' && race?.mode === 'laps')
  const sorted = [...players]
  if (finished && race) sorted.sort((a, b) => race.order.indexOf(a.slot) - race.order.indexOf(b.slot))
  else if (!ranked) sorted.sort((a, b) => a.slot - b.slot)
  const showLifeSetup = phase === 'practice' && (setup?.mode === 'elimination' || setup?.mode === 'battle')
  const editLifeSetup = showLifeSetup && slot === 0
  driversHeading.hidden = !panel || !players.length || (!!soloRace && !finished)
  document.querySelector('#driver-count')!.textContent = String(players.length).padStart(2, '0')
  const roster = sorted.map((player, index) => ({
    model: player.model ?? 0,
    rank: ranked ? index + 1 : undefined,
    reconnecting: player.reconnecting,
    sittingOut: !!race?.lives && race.phase === 'racing' && isDriverOut(race, player.slot),
    name: player.name ?? `Driver ${player.slot + 1}`,
    lives: race?.lives?.[player.slot],
    initialLives: race ? startingLivesFor(race.setup, player.slot) : undefined,
    slot: player.slot,
    ready: setup?.ready.includes(player.slot),
    remote: player.slot !== slot,
    ai: player.computer,
    host: player.slot === 0,
    lap: race?.mode === 'laps' && (race.phase === 'racing' || race.phase === 'finished')
      ? Math.min(player.laps + 1, raceLaps) : undefined,
  }))
  const rosterKey = JSON.stringify([panel, !!setup, finished, showLifeSetup, editLifeSetup, !!update.reconnecting, roster])
  if (rosterKey !== lastRoster) {
    const ownFocused = (document.activeElement as HTMLElement | null)?.dataset.own
    const focusedLifeSlot = (document.activeElement as HTMLSelectElement | null)?.dataset.lifeSlot
    lastRoster = rosterKey
    drivers.hidden = roster.length === 0 || (!!soloRace && phase === 'practice')
    drivers.replaceChildren(...roster.map(({ name, model, slot: driverSlot, ready, remote, ai, host, lap, lives, initialLives, rank, reconnecting, sittingOut }) => {
      const row = document.createElement('li')
      row.style.setProperty('--driver-colour', carColours[driverSlot])
      if (panel) {
        // Your own picture opens the garage while the room is in the lobby.
        const mine = !remote && phase === 'practice'
        const picture = document.createElement(mine ? 'button' : 'span')
        picture.className = 'driver-picture'
        picture.innerHTML = '<i class="car-art"></i>'
        showCar(picture.querySelector<HTMLElement>('.car-art')!, model)
        if (picture instanceof HTMLButtonElement) {
          picture.type = 'button'
          picture.dataset.own = 'car'
          picture.disabled = !!update.reconnecting
          picture.setAttribute('aria-label', 'Change your car')
          picture.insertAdjacentHTML('beforeend', '<b>Change</b>')
        }
        row.append(picture)
      } else row.innerHTML = carIcon
      if (!panel && roster.length > 2) {
        const number = document.createElement('span')
        number.className = 'driver-number'
        number.textContent = String(driverSlot + 1)
        number.setAttribute('aria-label', 'Car ' + (driverSlot + 1))
        row.append(number)
      }
      const label = document.createElement('bdi')
      label.className = 'driver-name'
      label.textContent = name
      if (rank) {
        const place = document.createElement('span')
        place.className = 'place'
        place.textContent = String(rank)
        row.prepend(place)
      }
      const words = panel ? document.createElement('div') : row
      if (words !== row) {
        words.className = 'driver-words'
        row.append(words)
      }
      words.append(label)
      if (!remote) {
        const you = document.createElement('span')
        you.className = 'you'
        you.textContent = 'You'
        words.append(you)
      }
      if (ai) {
        const tag = document.createElement('span')
        tag.className = 'ai'
        tag.textContent = 'AI'
        words.append(tag)
      }
      if (reconnecting) {
        const status = document.createElement('span')
        status.className = 'driver-detail'
        status.textContent = 'Reconnecting'
        words.append(status)
      }
      if (setup && !finished) {
        if (host) {
          const badge = document.createElement('span')
          badge.className = 'you'
          badge.textContent = 'Host'
          words.append(badge)
        } else {
          const status = document.createElement('span')
          status.className = 'driver-detail driver-ready-status'
          status.classList.toggle('is-ready', !!ready)
          status.textContent = ready ? 'Ready' : 'Not ready'
          words.append(status)
        }
      }
      if (showLifeSetup && initialLives !== undefined) {
        if (editLifeSetup) {
          const label = document.createElement('label')
          label.className = 'driver-life-select'
          label.append('Lives')
          const select = document.createElement('select')
          select.dataset.lifeSlot = String(driverSlot)
          select.setAttribute('aria-label', 'Starting lives for ' + name)
          for (let count = 1; count <= maxStartingLives; count++) {
            select.add(new Option(String(count), String(count), false, count === initialLives))
          }
          label.append(select)
          row.append(label)
        } else {
          const detail = document.createElement('span')
          detail.className = 'driver-detail lives'
          detail.textContent = initialLives === 1 ? '1 life' : `${initialLives} lives`
          row.append(detail)
        }
      }
      if (lives !== undefined) {
        const detail = document.createElement('span')
        detail.className = 'driver-detail lives'
        detail.textContent = `${lives}/${initialLives} lives`
        if (sittingOut) row.classList.add('driver-out')
        row.append(detail)
      }
      if (lap !== undefined) {
        const detail = document.createElement('span')
        detail.className = 'driver-detail'
        detail.textContent = `Lap ${lap}/${raceLaps}`
        row.append(detail)
      }
      if (panel && !remote && phase === 'practice') {
        const edit = document.createElement('button')
        edit.type = 'button'
        edit.className = 'edit-name'
        edit.dataset.own = 'name'
        edit.disabled = !!update.reconnecting
        edit.setAttribute('aria-label', 'Edit your name')
        edit.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-edit"/></svg>'
        row.append(edit)
      }
      return row
    }))
    if (ownFocused) drivers.querySelector<HTMLElement>(`[data-own="${ownFocused}"]`)?.focus()
    if (focusedLifeSlot !== undefined) drivers.querySelector<HTMLSelectElement>(`select[data-life-slot="${focusedLifeSlot}"]`)?.focus()
  }

  for (const select of drivers.querySelectorAll<HTMLSelectElement>('select[data-life-slot]')) {
    select.disabled = !!update.reconnecting || expectedSetupRevision !== undefined
  }

  const inviting = !soloRace && phase === 'practice' && slot === 0 && players.length < maxDrivers
  shareButton.hidden = !inviting
  if (shareButton.hidden) {
    shareOptions.hidden = true
    shareButton.setAttribute('aria-expanded', 'false')
  }
}

async function sharePlaytestMetrics() {
  const report = room?.metricsReport
  if (!report) return
  const text = 'Ledge GP playtest metrics\n' + report
  const data = { text }
  if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
    try {
      await navigator.share(data)
      return
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return
    }
  }
  if (lastRoomUpdate.snapshot?.race.phase !== 'finished') return
  try {
    await navigator.clipboard.writeText(text)
    metricsFeedback.textContent = 'Metrics copied'
  } catch {
    if (lastRoomUpdate.snapshot?.race.phase !== 'finished') return
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }))
    const download = document.createElement('a')
    download.href = url
    download.download = 'ledge-gp-metrics.txt'
    download.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    metricsFeedback.textContent = 'Metrics download started'
  }
  metricsFeedback.hidden = lastRoomUpdate.snapshot?.race.phase !== 'finished'
}

function configureSharing(url: string) {
  const feedback = document.querySelector<HTMLElement>('#share-feedback')!
  const data = { title: 'Ledge GP', text: 'Join my Ledge GP room', url }
  document.querySelector<HTMLAnchorElement>('#whatsapp-invite')!.href =
    'https://wa.me/?text=' + encodeURIComponent(data.text + ' ' + url)
  document.querySelector<HTMLAnchorElement>('#email-invite')!.href =
    'mailto:?subject=' + encodeURIComponent(data.title) + '&body=' + encodeURIComponent(data.text + '\n' + url)
  shareButton.addEventListener('click', async () => {
    if (navigator.share && (!navigator.canShare || navigator.canShare(data))) {
      try {
        await navigator.share(data)
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return
      }
    }
    shareOptions.hidden = !shareOptions.hidden
    if (!shareOptions.hidden) document.querySelector<HTMLButtonElement>('#copy-invite')!.focus()
    shareButton.setAttribute('aria-expanded', String(!shareOptions.hidden))
  })
  document.querySelector<HTMLButtonElement>('#copy-invite')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url)
      feedback.textContent = 'Link copied'
    } catch {
      feedback.textContent = 'Use WhatsApp or Email to share the invite'
    }
  })
}

const keyActions = new Map<string, DigitalControl>([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ShiftLeft', 'boost'], ['Space', 'use'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
/** What a car carries, each by a key of its own. Space uses the newest. */
const useKeys = new Map<string, CarriedKind>([['Digit1', 'slick'], ['Digit2', 'jets'], ['Digit3', 'horn']])
const keys = new Set<string>()
const driveButtons = bindDrivingButtons((direction, time) => room?.steeringPointer(direction, time))
const driveStick = bindDriveStick(document.querySelector<HTMLElement>('[data-drive-stick]')!)
const steeringChoice = document.querySelector<HTMLElement>('#steering-choice')!
let stickOn = false
function showSteering(choice = savedSteering()) {
  stickOn = choice === 'stick'
  gameShell.classList.toggle('stick-steering', stickOn)
  segments(steeringChoice, 'steering', choice)
  document.querySelector('#steering-hint')!.textContent = choice === 'stick'
    ? 'Push or tap the ring on the side you want the car to go on screen.'
    : 'Tap or slide left and right. Left and right are the car’s own, so they swap over when it drives towards you.'
}
steeringChoice.addEventListener('click', event => {
  const choice = (event.target as HTMLElement).dataset.steering
  if (choice !== 'bar' && choice !== 'stick') return
  saveSteering(choice)
  clearControls()
  showSteering(choice)
})
showSteering()
// Settings › Profile: every track's best lap can be cleared, after asking. Deleting a profile leaves them, as it leaves the car and
// steering chosen as a guest: they belong to the browser.
const resetLaps = document.querySelector<HTMLButtonElement>('#reset-best-laps')!
const resetLapsPrompt = document.querySelector<HTMLElement>('#reset-laps-prompt')!
const lapsNote = (words: string) => { document.querySelector('#profile-status')!.textContent = words }
resetLaps.addEventListener('click', () => {
  if (!keptLaps.any) return lapsNote('No best laps to reset yet.')
  lapsNote('')
  resetLapsPrompt.hidden = false
  document.querySelector<HTMLButtonElement>('#keep-best-laps')!.focus()
})
document.querySelector('#keep-best-laps')!.addEventListener('click', () => {
  resetLapsPrompt.hidden = true
  resetLaps.focus()
})
document.querySelector('#confirm-reset-laps')!.addEventListener('click', () => {
  keptLaps.reset()
  resetLapsPrompt.hidden = true
  lapsNote('Best laps reset.')
  resetLaps.focus()
})
let resetRequested = false
const showCarrying = carrying(document.querySelector<HTMLElement>('#carrying')!)
const stuckPrompt = document.querySelector<HTMLElement>('#stuck-prompt')!
// The fastest solo laps kept in this browser. Settings can clear them: see `resetLaps` below.
const keptLaps = bestLaps()
// The keyboard's help shows on the same screens (style.css): anything else drives by touch.
const driveHints = firstDriveHints(() => !matchMedia('(hover: hover) and (pointer: fine)').matches, savedSteering)
const stuckRecover = document.querySelector<HTMLButtonElement>('#stuck-recover')!
// A second finger, with the first on the pedals, makes no click. A click without a pointer is the keyboard's.
stuckRecover.addEventListener('pointerup', () => { resetRequested = true })
stuckRecover.addEventListener('click', event => { if (!event.detail) resetRequested = true })

if (online) {
  createRoom.hidden = false
  createRoom.addEventListener('click', () => navigateTo(newRoomUrl(pageUrl, soloCourse)))
  if (roomCode !== null) {
    const creating = pageUrl.hash === '#create'
    const requested = pageUrl.searchParams.get('track')
    const initialTrack = (creating || soloRace) && isCourseId(requested) ? requested : undefined
    const computers = soloRace?.opponents ?? 0
    pageUrl.hash = ''
    // A solo race keeps its address, so that reloading a race the server has dropped starts it afresh.
    const soloAddress = soloRace && pageUrl.href
    for (const choice of ['track', 'cpu', 'mode', 'powerUps']) pageUrl.searchParams.delete(choice)
    history.replaceState(null, '', soloAddress ?? pageUrl.href)
    configureSharing(inviteUrl(pageUrl, roomCode))
    leaveRoom.hidden = false
    pageUrl.searchParams.delete('room')
    leaveRoom.href = pageUrl.href
    gameShell.classList.add('room-active')
    if (soloRace) {
      document.querySelector('#panel-kicker')!.textContent = 'Solo'
      relabel(leaveRoom, 'Main menu')
      relabel(backLobby, 'Change setup')
      document.querySelector('#leave-race-description')!.textContent = 'Leaving ends this race. Change the setup to pick another track, car or opponents.'
      relabel(leavePrompt.querySelector<HTMLButtonElement>('[value="lobby"]')!, 'Change setup')
      relabel(leavePrompt.querySelector<HTMLButtonElement>('[value="leave"]')!, 'Main menu')
    }
    document.querySelector<HTMLElement>('#game-title')!.hidden = true
    drivers.addEventListener('click', event => {
      const own = (event.target as Element).closest<HTMLElement>('[data-own]')?.dataset.own
      if (own === 'name') openNameForm(true)
      else if (own === 'car') chooseCar({ next: 'Confirm car', icon: 'check', current: garageCars.indexOf(savedCar()), pick(car, index) {
        saveCar(car)
        room?.setModel(index)
      } })
    })
    leaveRoom.addEventListener('click', event => {
      if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) room?.leave()
    })
    leaveRace.addEventListener('click', () => {
      clearControls()
      leavePrompt.returnValue = 'stay'
      leavePrompt.showModal()
    })
    leavePrompt.addEventListener('close', () => {
      if (leavePrompt.returnValue === 'lobby') return backLobby.click()
      if (leavePrompt.returnValue !== 'leave') return
      room?.leave()
      navigateTo(leaveRoom.href)
    })
    backLobby.addEventListener('click', () => {
      if (soloRace) {
        room?.leave()
        return navigateTo(new URL('./?chooseTrack=1', pageUrl))
      }
      const setup = lastRoomUpdate.snapshot?.race.setup
      if (setup) room?.updateRaceSetup(setup.revision, { action: 'lobby' })
    })
    shareMetrics.addEventListener('click', sharePlaytestMetrics)

    lobbyPowerUps.addEventListener('click', event => {
      const choice = (event.target as HTMLElement).dataset.powerUps
      if (!choice || (choice === 'on') === !!lastRoomUpdate.snapshot?.race.setup.powerUps) return
      changeSetup({ action: 'powerUps', on: choice === 'on' })
      renderRoom(lastRoomUpdate)
    })
    lobbyComputers.addEventListener('click', event => {
      const count = Number((event.target as HTMLElement).dataset.computers ?? NaN)
      if (!Number.isInteger(count) || count === (lastRoomUpdate.snapshot?.race.setup.computers ?? 0)) return
      changeSetup({ action: 'computers', count })
      renderRoom(lastRoomUpdate)
    })
    lobbyModes.addEventListener('click', event => {
      const mode = (event.target as HTMLElement).dataset.mode
      if ((mode !== 'laps' && mode !== 'elimination' && mode !== 'battle') || mode === lastRoomUpdate.snapshot?.race.setup.mode) return
      changeSetup({ action: 'mode', mode })
      renderRoom(lastRoomUpdate)
    })
    lobbyTrack.addEventListener('click', () => {
      const current = lastRoomUpdate.snapshot?.race.setup.track ?? defaultCourse
      chooseTrack({ kicker: 'Multiplayer', next: 'Confirm track', icon: 'check', current, pick(track) {
        closeTracks()
        if (track === (lastRoomUpdate.snapshot?.race.setup.track ?? defaultCourse)) return
        changeSetup({ action: 'track', track })
        renderRoom(lastRoomUpdate)
      } })
    })
    drivers.addEventListener('change', event => {
      const select = event.target
      if (!(select instanceof HTMLSelectElement) || select.dataset.lifeSlot === undefined) return
      const snapshot = lastRoomUpdate.snapshot
      const setup = snapshot?.race.setup
      const driverSlot = Number(select.dataset.lifeSlot)
      const lives = Number(select.value)
      if (!setup || snapshot?.race.phase !== 'practice' || setup.mode === 'laps' ||
          lastRoomUpdate.slot !== 0 || select.disabled || expectedSetupRevision !== undefined ||
          !snapshot.players.some(player => player.slot === driverSlot) || lives === startingLivesFor(setup, driverSlot)) return
      changeSetup({ action: 'lives', driverSlot, lives })
      renderRoom(lastRoomUpdate)
    })
    readyButton.addEventListener('click', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      const slot = lastRoomUpdate.slot
      if (!setup || slot === undefined || readyButton.disabled) return
      room?.updateRaceSetup(setup.revision, { action: 'ready', ready: !setup.ready.includes(slot) })
    })
    startRace.addEventListener('click', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      if (!setup || startRace.disabled) return
      if (soloDropped) {
        // The address starts the same race afresh. Reloading also fetches the game as it now is, in step with the updated server.
        room?.leave()
        return location.reload()
      }
      room?.updateRaceSetup(setup.revision, { action: lastRoomUpdate.snapshot?.race.phase === 'finished' ? 'rematch' : 'start' })
    })

    const nameKey = `rally-name:${roomCode}`
    let saved: string | null = null
    try { saved = sessionStorage.getItem(nameKey) } catch { /* Storage can be unavailable. */ }
    let driverName = parseDriverName(saved) ?? (saved === null ? driver?.name : '') ?? ''
    const nameInput = document.querySelector<HTMLInputElement>('#driver-name')!
    const title = document.querySelector<HTMLElement>('#driver-prompt-title')!
    const submit = document.querySelector<HTMLButtonElement>('#submit-driver-name')!
    const skip = document.querySelector<HTMLButtonElement>('#skip-driver-name')!
    const cancelEdit = document.querySelector<HTMLButtonElement>('#cancel-driver-edit')!
    const cancelJoin = document.querySelector<HTMLAnchorElement>('#cancel-join')!
    const joinCar = document.getElementById('join-car-card')!
    joinCar.addEventListener('click', () => chooseCar({ next: 'Confirm car', icon: 'check', current: garageCars.indexOf(savedCar()), pick(car, index) {
      saveCar(car)
      showCarCard(joinCar, index)
    } }))
    nameInput.maxLength = driverNameLimit
    cancelJoin.href = leaveRoom.href

    function openNameForm(editing: boolean) {
      document.getElementById('join-settings')!.hidden = editing
      title.textContent = editing ? 'Edit name' : creating ? 'Create room' : 'Join race'
      relabel(submit, editing ? 'Save name' : creating ? 'Create room' : 'Join room')
      relabel(skip, creating ? 'Create as guest' : 'Join as guest')
      document.getElementById('join-car')!.hidden = editing
      showCarCard(joinCar, garageCars.indexOf(savedCar()))
      skip.hidden = cancelJoin.hidden = editing
      cancelEdit.hidden = !editing
      nameInput.enterKeyHint = editing ? 'done' : 'go'
      nameInput.value = driverName
      nameInput.setCustomValidity('')
      if (editing) clearControls()
      driverPrompt.showModal()
      if (editing || matchMedia('(hover: hover) and (pointer: fine)').matches) nameInput.focus()
    }

    function useDriverName(name: string) {
      driverName = name
      try { sessionStorage.setItem(nameKey, name) } catch { /* Keep the name in memory. */ }
      driverPrompt.close()
      if (room) room.setName(name)
      else room = new OnlineRoom(roomCode!, name, renderRoom, roomVoice, initialTrack, gameplayViewport, battleLag ? 80 : 0, battleLag ? -30 : 0, computers)
    }

    document.getElementById('join-settings')!.onclick = () => {
      document.getElementById('settings-open')!.click()
      settingsTab('profile')
      settingsPanel.addEventListener('close', () => {
        if (!driver) return
        chooseModel(driver.model)
        nameInput.value = driver.name
        showCarCard(joinCar, garageCars.indexOf(savedCar()))
      }, { once: true })
    }
    cancelEdit.addEventListener('click', () => driverPrompt.close())
    skip.addEventListener('click', () => useDriverName(''))
    driverPrompt.addEventListener('cancel', event => { if (!room) event.preventDefault() })
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''))
    document.querySelector('#driver-form')!.addEventListener('submit', event => {
      event.preventDefault()
      const name = parseDriverName(nameInput.value)
      if (!name) {
        nameInput.setCustomValidity('Enter a display name.')
        nameInput.reportValidity()
        return
      }
      useDriverName(name)
    })
    if (driverName || saved === '' || soloRace) room = new OnlineRoom(roomCode, driverName, renderRoom, roomVoice, initialTrack, gameplayViewport, battleLag ? 80 : 0, battleLag ? -30 : 0, computers)
    else openNameForm(false)
  }
}

const pauseScreen = document.querySelector<HTMLDialogElement>('#pause-screen')!

function startDrive(track: Course['id']) {
  const next = new URL('./?track=' + track, pageUrl)
  if (rtt !== undefined) {
    next.searchParams.set('rtt', String(rtt))
    if (jitter) next.searchParams.set('jitter', String(jitter))
    const metrics = pageUrl.searchParams.get('metrics')
    if (metrics !== null) next.searchParams.set('metrics', metrics)
  }
  navigateTo(next)
}

/** Computer drivers need the server, which the standalone game and network practice do without. */
const canRace = online && rtt === undefined
// While driving, the screen opens on that drive. From the menu it opens on whatever was chosen last.
const soloSetup = atMenu ? savedSoloSetup() : { ...savedSoloSetup(), track: soloCourse, opponents: 0 }
const soloScreen = document.querySelector<HTMLDialogElement>('#solo-screen')!
const soloTrackCard = document.querySelector<HTMLElement>('#solo-track')!, soloCarCard = document.querySelector<HTMLElement>('#solo-car')!
const soloOpponents = document.querySelector<HTMLElement>('#solo-opponents')!
const soloModes = document.querySelector<HTMLElement>('#solo-modes')!, soloPowerUps = document.querySelector<HTMLElement>('#solo-power-ups')!
const soloStart = document.querySelector<HTMLButtonElement>('#solo-start')!

function showSoloSetup() {
  const track = courses[soloSetup.track ?? soloCourse], racing = canRace && soloSetup.opponents > 0
  soloTrackCard.querySelector<HTMLElement>('.room-art')!.dataset.track = track.id
  soloTrackCard.querySelector('strong')!.textContent = track.name
  showCarCard(soloCarCard, garageCars.indexOf(savedCar()))
  document.querySelector<HTMLElement>('#solo-opponents-choice')!.hidden = !canRace
  segments(soloOpponents, 'opponents', String(soloSetup.opponents))
  segments(soloModes, 'mode', soloSetup.mode)
  segments(soloPowerUps, 'powerUps', soloSetup.powerUps ? 'on' : 'off')
  for (const choice of soloScreen.querySelectorAll<HTMLElement>('[data-race]')) choice.hidden = !racing
  document.querySelector('#solo-rule')!.textContent = !racing ? 'Just you and the clock. Chase your best lap.' : soloSetup.mode === 'laps'
    ? 'Three laps against the AI.' : 'Last driver standing. Keep up, or lose a life.'
  relabel(soloStart, racing ? 'Start race' : 'Start drive')
}

/** Track, car and opponents on one screen. */
function planDrive() {
  showSoloSetup()
  soloScreen.showModal()
  soloStart.focus()
}
soloTrackCard.addEventListener('click', () => chooseTrack({
  kicker: 'Solo', next: 'Confirm track', icon: 'check', current: soloSetup.track ?? soloCourse, pick(track) {
    soloSetup.track = track
    showSoloSetup()
    closeTracks()
  },
}))
soloCarCard.addEventListener('click', () => chooseCar({
  next: 'Confirm car', icon: 'check', current: garageCars.indexOf(savedCar()), pick(car) {
    saveCar(car)
    showSoloSetup()
  },
}))
soloScreen.addEventListener('click', event => {
  const { opponents, mode, powerUps } = (event.target as HTMLElement).dataset
  if (opponents) soloSetup.opponents = Number(opponents)
  else if (mode === 'laps' || mode === 'elimination') soloSetup.mode = mode
  else if (powerUps) soloSetup.powerUps = powerUps === 'on'
  else return
  showSoloSetup()
})
soloStart.addEventListener('click', () => {
  const track = soloSetup.track ??= soloCourse
  // Practice leaves the choice of opponents alone: it cannot be made there.
  saveSoloSetup(canRace ? soloSetup : { ...savedSoloSetup(), track })
  if (canRace && soloSetup.opponents) navigateTo(soloRaceUrl(pageUrl, track, soloSetup))
  else startDrive(track)
})

if (atMenu) {
  document.querySelector('#menu-solo')!.addEventListener('click', planDrive)
  document.querySelector('#menu-garage')!.addEventListener('click', () => chooseCar({
    next: 'Confirm car', icon: 'check', current: garageCars.indexOf(savedCar()), pick: saveCar,
  }))
  loadingStage(40)
  const shown = mainMenu(invited === null ? '' : 'That room link isn’t valid. Ask for a new invite.')
  // Once the rest of this file has run, and the menu's music and the volumes are set.
  const heard = Promise.resolve().then(soundReady)
  void shown.then(async () => {
    // Asked once, on the way in. Someone back from a race gets the music at their first touch, if not sooner.
    if (!await heard && !fromGame()) await waitForStart()
    finishLoading()
    if (pageUrl.searchParams.get('chooseTrack') === '1') planDrive()
  })
} else if (!roomCode) {
  gameShell.classList.add('solo-active')
  document.querySelector<HTMLElement>('.game-menu')!.hidden = false
  document.querySelector('#game-title h1')!.textContent = courses[soloCourse].name
  document.querySelector('#solo-recover')!.addEventListener('click', () => { resetRequested = true })
  document.querySelector('#pause-open')!.addEventListener('click', pause)
  document.querySelector('#pause-track')!.addEventListener('click', planDrive)
  document.querySelector('#pause-garage')!.addEventListener('click', () => chooseCar({
    next: 'Confirm car', icon: 'check', current: garageCars.indexOf(savedCar()), async pick(car, index) {
      await raceView?.setCar(car, index)
      saveCar(car)
    },
  }))
  const toMenu = document.querySelector<HTMLButtonElement>('#pause-menu')!
  // Network practice has no main menu: its address always starts a drive.
  toMenu.hidden = rtt !== undefined
  toMenu.addEventListener('click', () => navigateTo(new URL('./', pageUrl)))
}

function pause() {
  clearControls()
  pauseScreen.showModal()
}

// Solo waits here when the browser wants a touch before it plays any sound. The touch starts it (sound-keeper.ts).
const soundGate = document.querySelector<HTMLDialogElement>('#sound-gate')!
function waitForTouch(words: string) {
  if (menuOpen()) return
  clearControls()
  soundGate.querySelector('strong')!.textContent = words
  soundGate.showModal()
}
soundGate.addEventListener('keydown', event => {
  // Any key is as good as a tap, and a driving key held from here drives. Escape does not count as a touch, so it starts nothing.
  event.preventDefault()
  if (event.code !== 'Escape' && !event.repeat) soundGate.close()
})

window.addEventListener('keydown', (event) => {
  if (event.isComposing || atMenu || menuOpen()) return
  if (event.code === 'Escape' && !event.repeat && (!roomCode || !leaveRace.hidden)) {
    event.preventDefault()
    if (roomCode) leaveRace.click()
    else pause()
    return
  }
  if (event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return
  if (keyActions.has(event.code) || useKeys.has(event.code)) {
    event.preventDefault()
    if (!gridLocked && !event.repeat) keys.add(event.code)
  }
  if (event.code === 'KeyR' && !event.repeat && !gridLocked) resetRequested = true
})
window.addEventListener('keyup', (event) => keys.delete(event.code))

function clearControls() {
  resetRequested = false
  keys.clear()
  driveButtons.clear()
  driveStick.clear()
  room?.releaseControls()
}
window.addEventListener('blur', clearControls)
window.addEventListener('pagehide', clearControls)
document.addEventListener('fullscreenchange', clearControls)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearControls()
  else if (raceView?.driving) void soundReady().then(ready => { if (!ready && !document.hidden) waitForTouch('Tap to resume') })
})

const renderers = {
  garage: async () => (await import('./garage/garage-room-render.ts')).garageRoomRenderer,
  desk: async () => (await import('./office/office-room-render.ts')).officeRoomRenderer,
  games: async () => (await import('./games/games-room-render.ts')).gamesRoomRenderer,
  bathroom: async () => (await import('./bathroom/bathroom-room-render.ts')).bathroomRoomRenderer,
  garden: async () => (await import('./garden/garden-room-render.ts')).gardenRoomRenderer,
  beach: async () => (await import('./beach/beach-room-render.ts')).beachRoomRenderer,
  kitchen: async () => (await import('./kitchen/kitchen-room-render.ts')).kitchenRoomRenderer,
  living: async () => (await import('./living/living-room-render.ts')).livingRoomRenderer,
  supermarket: async () => (await import('./supermarket/supermarket-room-render.ts')).supermarketRoomRenderer,
  nursery: async () => (await import('./nursery/nursery-room-render.ts')).nurseryRoomRenderer,
  bedroom: async () => (await import('./bedroom/bedroom-room-render.ts')).bedroomRoomRenderer,
}

function clock(seconds: number) {
  const tenths = Math.floor(seconds * 10)
  return Math.floor(tenths / 600) + ':' + String(Math.floor(tenths / 10) % 60).padStart(2, '0') + '.' + tenths % 10
}

class RaceView {
  private showPlace?: ReturnType<typeof courseMap>
  private lap = document.querySelector('#lap-number')!
  private time = document.querySelector('#lap-time')!
  private best = document.querySelector('#best-lap')!
  private status = document.querySelector('#status')!
  private hintWords = document.querySelector('#hint-words')!
  private solo?: Awaited<ReturnType<typeof import('./solo-drive.ts').soloDrive>>
  /** The browser is holding the sound back, so the drive starts with a tap. */
  private silent = false
  get driving() { return !!this.solo }
  /** The solo car after its last step, for the steering stick to aim by. */
  private soloCar?: { heading: number; vx: number; vy: number }
  /** Solo: keeps the fastest lap on this track, in this browser. */
  private records = lapWatch(soloCourse, layoutOf(courses[soloCourse]), keptLaps)
  private canvas?: HTMLCanvasElement
  private marker?: HTMLElement
  private draw?: Awaited<ReturnType<typeof garageRoomRenderer>>
  private spatialTrack?: Course['id']
  /** The one track that is loaded. It is kept while the room is away, and released when another takes its place. */
  private view?: {track:Course['id'];canvas:HTMLCanvasElement;draw?:Awaited<ReturnType<typeof garageRoomRenderer>>}
  private shared: SharedView | false = false
  constructor() {
    new ResizeObserver(() => { room?.reportViewport(); this.fitCanvas() }).observe(gameArea)
    if (rtt !== undefined) {
      this.time.textContent = rtt + ' ms'
      this.lap.textContent = jitter ? 'RTT · +' + jitter + ' ms jitter' : 'Added RTT'
      document.querySelector('#game-title')!.setAttribute('aria-label', 'Solo network practice')
      const code = newRoomUrl(pageUrl, soloCourse).searchParams.get('room')!
      room = new OnlineRoom(code, '', update => {
        lastRoomUpdate = update
        const driving = update.snapshot && !update.reconnecting
        const skipped = update.snapshot?.garage?.skipped?.[update.slot ?? 0]
        const held = heldInRoom(update.snapshot?.garage, update.slot ?? 0)
        this.status.textContent = driving && !skipped && !held ? '' : update.message ?? ''
      }, undefined, soloCourse, gameplayViewport, rtt, jitter)
      finishLoading()
    } else if (!roomCode) {
      const canvas = document.createElement('canvas')
      canvas.className = 'desk-room-canvas'
      gameArea.append(canvas)
      this.showPlace = courseMap(courses[soloCourse].points)
      loadingTrack(courses[soloCourse].name)
      const times = pageUrl.searchParams.get('loadtimes') === '1' ? import('./load-times.ts') : undefined
      void Promise.resolve(times).then(() => import('./solo-drive.ts')).then(({ soloDrive }) => soloDrive(canvas, soloCourse))
        .then(async drive => {
          this.silent = !await soundReady()
          this.solo = drive
        })
        .catch(error => {
          console.error(error)
          this.status.textContent = startupError(canvas, courses[soloCourse].name)
          // Another try will not help a browser that cannot draw it.
          if (canvas.getContext('webgl2')) loadingFailed()
          else finishLoading()
        })
    } else if (soloRace) loadingTrack(courses[soloCourse].name)
    else finishLoading()
    addEventListener('graphicslost', () => {
      if (document.querySelector('.graphics-lost')) return
      const notice = document.createElement('p')
      notice.className = 'graphics-lost'
      notice.setAttribute('role', 'alert')
      notice.textContent = 'Your device ran out of graphics memory. Close other tabs, then reload the page.'
      document.body.append(notice)
      finishLoading()
    })
  }
  async setCar(car: (typeof garageCars)[number], index: number) {
    if (this.solo) await this.solo.setCar(car)
    else room?.setModel(index)
  }

  private showTrack(track: Course['id']|undefined) {
    const active=track!==undefined
    if(this.spatialTrack===track)return
    this.spatialTrack=track
    if(this.canvas)this.canvas.hidden=true
    if(this.marker)this.marker.hidden=true
    this.draw=undefined
    if(track){
      setMap(track)
      this.showPlace = courseMap(courses[track].points, carColours)
      let view=this.view
      if(view&&view.track!==track){
        // First, so that the two are never in memory together. One still loading is released when it arrives.
        roomTracks.delete(view.track)
        this.view=undefined
        view.canvas.remove()
        try { view.draw?.release() } catch(error) { console.error(error) }
        view=undefined
      }
      if(!view){
        const canvas=document.createElement('canvas')
        canvas.className='desk-room-canvas'
        gameArea.append(canvas)
        const next:NonNullable<typeof this.view>={track,canvas}
        this.view=next
        view=next
        const tints=carColours.map(colour=>parseInt(colour.slice(1),16))
        const load = renderers[track]().then(create => create(canvas, tints))
        void load.then(draw=>{
          if(this.view!==next)return draw.release()
          next.draw=draw
          if(this.spatialTrack===track)this.draw=draw
        }).catch(error=>{
          console.error(error)
          if(this.view!==next)return
          canvas.dataset.failed=startupError(canvas, courses[track].name)
          if (roomCode) {
            roomTracks.set(track, 'failed')
            renderRaceSetup(lastRoomUpdate)
          }
        })
      }
      this.canvas=view.canvas
      this.canvas.hidden=false
      this.draw=view.draw
      if(!this.marker){
        this.marker=document.createElement('span')
        this.marker.className='local-car-marker'
        this.marker.textContent='YOU'
        this.marker.hidden=true
        this.marker.setAttribute('aria-hidden','true')
        gameArea.append(this.marker)
      }
    } else this.canvas=undefined
    gameArea.classList.toggle('loading-desk',active&&!this.draw&&!this.canvas?.dataset.failed)
    if (track) {
      gameArea.setAttribute('aria-label', courses[track].name + ' circuit')
      this.fitCanvas()
    }
  }

  private fitCanvas() {
    if (!this.canvas) return
    const { clientWidth: width, clientHeight: height } = gameArea
    const { width: w, height: h } = this.shared ? fitSharedView(width, height, this.shared) : { width, height }
    const frame = { left: `${(width - w) / 2}px`, top: `${(height - h) / 2}px`,
      width: `${w}px`, height: `${h}px` }
    // Only the elimination boundary is inset. The canvas always fills the viewport.
    Object.assign(eliminationFrame.style, frame)
    eliminationFrame.hidden = !this.shared
  }

  update(_time: number, delta: number) {
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) {
      const action = keyActions.get(key)
      if (action) controls[action] = true
      else controls.use = useKeys.get(key)
    }
    driveButtons.apply(controls, !gridLocked)
    if (stickOn && room) driveStick.point(controls, !gridLocked)
    else if (stickOn) driveStick.apply(controls, this.soloCar, !gridLocked)
    if (!gridLocked && (controls.gas || controls.brake)) gameShell.classList.add('keyboard-help-faded')
    const snapshot = lastRoomUpdate.snapshot
    if (this.solo) {
      if (resetRequested) this.solo.reset()
      resetRequested = false
      const paused = this.silent || menuOpen()
      const { car, engine, world, laps, time, missed, hint, stuck, last } = this.solo.frame(controls, paused ? 0 : delta)
      this.soloCar = car
      // Only now that the track is drawn and the loading screen has gone.
      if (this.silent) {
        this.silent = false
        waitForTouch('Tap to start')
      }
      if (paused) stopDriving()
      else driveAudio(world, car, engine, controls, delta)
      this.showPlace?.([car], 0)
      driveButtons.meter(car.charge)
      const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
      write(this.lap, 'Lap ' + (laps + 1))
      write(this.time, clock(time))
      // The fastest ever on this track, from this browser: there from the first corner of the next visit.
      const { best, beaten } = this.records.step(laps, last)
      write(this.best, best === undefined ? '' : 'Best ' + clock(best))
      const news = car.phase === 'crashed' ? 'Recovering to the last safe section…'
        : missed ? 'Lap didn’t count. Missed ' + missed + '.'
        : (stuck ? undefined : hint) ?? (last !== undefined && time < 2.5 ? 'Lap complete · ' + clock(last) + (beaten ? ' · New best' : '') : '')
      // A new driver's hints wait while the drive has something to say.
      // The clock the car is driven by: solo-drive.ts takes no more than 50 ms from a slow picture.
      const tip = driveHints.step(car, controls, paused ? 0 : Math.min(50, delta) / 1000, !news && !stuck)
      write(this.status, news)
      // Shown as an arrow at the control (hint-cues.css), and read out in words.
      write(this.hintWords, tip ?? '')
      const cue = tip && driveHints.showing
      if (gameShell.dataset.cue !== cue) {
        if (cue) gameShell.dataset.cue = cue
        else delete gameShell.dataset.cue
      }
      if (stuckPrompt.hidden === stuck) stuckPrompt.hidden = !stuck
      return
    }
    const racePhase = lastRoomUpdate.snapshot?.race.phase
    const identify = racePhase === 'countdown' || (racePhase === 'racing' && performance.now() < identifyUntil)
    if (!snapshot?.battle) battle.update(undefined, undefined, controls)
    this.showTrack(snapshot && snapshot.race.setup.mode !== 'battle' ? snapshot.race.setup.track ?? defaultCourse : undefined)
    if (!snapshot) {
      stopDriving()
      if (connectionNotice.textContent) connectionNotice.textContent = ''
    }
    if (room && snapshot) {
      const failed = this.canvas?.dataset.failed
      const slot = lastRoomUpdate.slot
      const charge = snapshot.players.find(p => p.slot === slot)?.car.charge
      driveButtons.meter(charge)
      showCarrying(racePhase === 'racing' ? snapshot.garage?.pick : undefined, slot)
      // A button for each thing there is to use.
      driveButtons.carried(racePhase === 'racing' && slot !== undefined ? unpackLoads(snapshot.garage?.pick?.held?.[slot]?.[1]) : [])
      if (failed) {
        gameArea.classList.remove('loading-desk')
        if (rtt !== undefined) this.status.textContent = failed
        else roomStatus.textContent = failed
      }
      const frame = room.frame(delta)
      if (snapshot.battle) {
        const players = snapshot.players.map(p => ({ ...p, car: frame?.cars[p.slot] ?? p.car }))
        battle.update({ ...snapshot, players }, slot, controls)
      }
      if (snapshot.battle || (this.draw && !failed)) room.sendControls(controls, resetRequested)
      resetRequested = false
      const showWarning = frame?.unstable && !lastRoomUpdate.reconnecting &&
        (racePhase === 'racing' || (racePhase === 'practice' && rtt !== undefined))
      const warning = showWarning ? 'Unstable connection' : ''
      if (connectionNotice.textContent !== warning) connectionNotice.textContent = warning
      const camera = frame ? frame.camera : snapshot.race.camera
      const shared = camera?.z !== undefined ? camera.boundary ?? deskSharedView : false
      if (shared === false ? this.shared !== false :
          !this.shared || shared.width !== this.shared.width || shared.height !== this.shared.height) {
        this.shared = shared
        this.fitCanvas()
      }
      if (snapshot.battle) {
        gameArea.classList.remove('loading-desk')
        if (this.marker) this.marker.hidden = true
        if (racePhase !== 'racing') stopDriving()
        return
      }
      if (frame && slot !== undefined && this.draw) {
        if (racePhase === 'racing' || rtt !== undefined) roomAudio(this.draw.world, frame, slot, controls, delta)
        else stopDriving()
        // The opaque lobby covers the circuit. Keep car swaps warm without rendering it every frame.
        const track = snapshot.race.setup.track ?? defaultCourse
        if (roomCode && racePhase === 'practice' && roomTracks.get(track) === 'drawn') {
          this.draw.syncModels(frame)
          return
        }
        // Power-ups not yet taken go on the corner map too.
        const pick = frame.desk?.garage?.pick, road = courses[track].points
        this.showPlace?.(frame.cars, slot, snapshot.race.mode === 'elimination', pick?.spots.filter((_, i) => pick.ready >> i & 1).map(spot => road[Math.floor(spot) % road.length]))
        const marker = this.draw(frame, slot, delta, identify)
        if (roomCode && !roomTracks.has(track)) {
          roomTracks.set(track, 'drawn')
          renderRaceSetup(lastRoomUpdate)
        }
        if (this.marker && this.canvas) {
          this.marker.hidden = !marker
          if (marker) {
            this.marker.style.left = (this.canvas.offsetLeft + marker.x) + 'px'
            this.marker.style.top = (this.canvas.offsetTop + marker.y) + 'px'
          }
        }
        gameArea.classList.remove('loading-desk')
      } else {
        stopDriving()
        if (this.marker) this.marker.hidden = true
      }
      return
    }
  }
}

if (atMenu) {
  setScene('menu')
  const garage = document.querySelector('#garage-screen')!
  garage.addEventListener('opened', () => setScene('lobby'))
  garage.addEventListener('close', () => setScene('menu'))
} else if (!roomCode) setMap(soloCourse)
else if (soloRace) setMap(soloCourse)
else if (!lastRoomUpdate.snapshot) setScene('lobby')
document.querySelector('#song')!.addEventListener('input', () => trySong(true))
document.querySelector('#settings')!.addEventListener('close', () => trySong(false))
enableAudio(mix)
// Many browsers allow sound here after a touch on the page before. Where they do not, the next touch starts it.
if (roomCode) void soundReady()
const profileCar = document.querySelector<HTMLElement>('#profile-car')!
const profileModel = document.querySelector<HTMLSelectElement>('#profile-model')!
if (atMenu && browserOnly) setupLocalSave(garageCars, forgetPick)
const settingsPanel = settings(clearControls, garageCars, () => garageCars.indexOf(savedCar()), setMix, model => showCarCard(profileCar, model))
profileCar.addEventListener('click', () => chooseCar({ next: 'Confirm car', icon: 'check', current: profileModel.selectedIndex, pick(_car, index) {
  profileModel.selectedIndex = index
  showCarCard(profileCar, index)
} }))
if (!roomCode) raceTools.hidden = true
const raceView = atMenu ? undefined : new RaceView()
let previous = performance.now()
function animate(now: number) {
  raceView?.update(now, Math.min(100, Math.max(0, now - previous)))
  previous = now
  requestAnimationFrame(animate)
}
if (raceView) requestAnimationFrame(animate)
