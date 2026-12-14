import { deskCrashed, deskGrounded, deskSurface } from './desk-drop.ts'
import { courses, defaultCourse, isCourseId, isPastRoad, projectedPosition } from './courses.ts'
import type { Course } from './courses.ts'
import { drawCourseArt, courseCardArt, loadDeskDrop } from './course-art.ts'
import Phaser from 'phaser'
import { createCar, fixedStep, stepCar } from './driving.ts'
import type { Controls, DigitalControl } from './driving.ts'
import { bindDrivingButtons } from './driving-buttons.ts'
import { drawWorkshop, loadWorkshop } from './workshop.ts'
import { OnlineRoom } from './online-room.ts'
import { RoomVoice } from './room-voice.ts'
import type { RoomUpdate } from './online-room.ts'
import { driverNameLimit, isDriverOut, parseDriverName, raceLaps, startingLives, maxDrivers, roomCodePattern, sharedView } from './room-protocol.ts'
import { groundPoint, groundScale, yaw } from './isometric.ts'
import { carColours, loadCars, ModelCar } from './model-car.ts'
import './style.css'
import { openModelReview } from './model-review.ts'
import type { deskRoomRenderer } from './desk-drop-room-render.ts'
import { deskSharedView } from './desk-drop-camera.ts'
import { finishLoading, navigateTo } from './loading-screen.ts'
import { presentWin, victoryCamera } from './race-celebration.ts'

const pageUrl = new URL(location.href)
const reviewingModels = pageUrl.searchParams.get('modelReview') === '1'
const roomCode = reviewingModels ? null : pageUrl.searchParams.get('room')
const roomControls = document.querySelector<HTMLElement>('#room-controls')!
const roomStatus = document.querySelector<HTMLElement>('#room-status')!
const drivers = document.querySelector<HTMLUListElement>('#drivers')!
const driverPrompt = document.querySelector<HTMLDialogElement>('#driver-prompt')!
const editDriverName = document.querySelector<HTMLButtonElement>('#edit-driver-name')!
const createRoom = document.querySelector<HTMLButtonElement>('#create-room')!
const shareButton = document.querySelector<HTMLButtonElement>('#share-room')!
const shareOptions = document.querySelector<HTMLElement>('#share-options')!
const gameShell = document.querySelector<HTMLElement>('main')!
gameShell.classList.toggle('driving', !roomCode && !reviewingModels)
const gameArea = document.querySelector<HTMLElement>('#game')!
const startRace = document.querySelector<HTMLButtonElement>('#start-race')!
const modeCards = document.querySelector<HTMLElement>('#mode-cards')!
const trackCards = document.querySelector<HTMLElement>('#track-cards')!
const stages = document.querySelector<HTMLElement>('#setup-stages')!
const setupStep = document.querySelector<HTMLElement>('#setup-step')!
const nextStage = document.querySelector<HTMLButtonElement>('#setup-next')!
const previousStage = document.querySelector<HTMLButtonElement>('#setup-back')!
let setupStage = 0
let expectedSetupRevision: number | undefined
const modeChoices = [...modeCards.querySelectorAll<HTMLButtonElement>('button')]
function createTrackCard(course: Course) {
  const card = document.createElement('button')
  card.type = 'button'
  card.className = 'choice-card'
  card.dataset.track = course.id
  const title = document.createElement('strong')
  const caption = document.createElement('small')
  title.textContent = course.name
  caption.textContent = course.setting
  card.append(courseCardArt(course),title,caption)
  return card
}
const trackChoices = Object.values(courses).map(createTrackCard)
trackCards.append(...trackChoices)
const soloPicker = document.querySelector<HTMLButtonElement>('#solo-track-picker')!
const soloTrackPrompt = document.querySelector<HTMLDialogElement>('#solo-track-prompt')!
const soloTrackCards = document.querySelector<HTMLElement>('#solo-track-cards')!
let soloCourse: Course['id'] = defaultCourse
const leaveRoom = document.querySelector<HTMLAnchorElement>('#leave-room')!
const leaveRace = document.querySelector<HTMLButtonElement>('#leave-race')!
const leavePrompt = document.querySelector<HTMLDialogElement>('#leave-race-prompt')!
const hud = document.querySelector<HTMLElement>('#room-hud')!
const lobbyInvite = document.querySelector<HTMLElement>('#lobby-invite')!
const setupNote = document.querySelector<HTMLElement>('#setup-note')!
let modeChanged = false
let room: OnlineRoom | undefined
let gridLocked = !!roomCode
let lastRoster = ''
let lastRoomUpdate: RoomUpdate = {}
const voiceButton = document.querySelector<HTMLButtonElement>('#voice-open')!
const voiceDialog = document.querySelector<HTMLDialogElement>('#voice-dialog')!
const roomVoice = new RoomVoice(voiceDialog, voiceButton, request => room?.sendVoice(request) ?? false,
  slot => lastRoomUpdate.snapshot?.players.find(player => player.slot === slot)?.name ?? `Driver ${slot + 1}`)
voiceButton.addEventListener('click', () => clearControls())
let identifyUntil = 0
let orientationWithdrawal: number | undefined
const portraitTouch = matchMedia('(orientation: portrait) and (pointer: coarse)')
const raceSetupPanel = document.querySelector<HTMLElement>('#race-setup')!
const readyButton = document.querySelector<HTMLButtonElement>('#confirm-ready')!
const eliminationFrame = document.querySelector<HTMLElement>('#elimination-frame')!
const rotateReady = document.createElement('span')
rotateReady.className = 'driver-detail driver-ready-status'
rotateReady.textContent = 'Rotate to landscape'
rotateReady.setAttribute('role', 'status')
const surround = '#171c1d'

function needsLandscape(mode?: string) {
  return mode === 'elimination' && portraitTouch.matches
}

const panelTitle = document.querySelector<HTMLElement>('#panel-title')!
const lobbyHeading = document.querySelector<HTMLElement>('.lobby-heading')!
const gridArt = document.querySelector<HTMLElement>('#grid-track-art')!
let gridTrack: Course['id'] | undefined
const modeRule = document.querySelector<HTMLElement>('#mode-rule')!
const backLobby = document.querySelector<HTMLButtonElement>('#back-lobby')!
const resultActions = document.querySelector<HTMLElement>('#result-actions')!
const shareMetrics = document.querySelector<HTMLButtonElement>('#share-metrics')!
const metricsFeedback = document.querySelector<HTMLElement>('#metrics-feedback')!

function renderRaceSetup({ snapshot, slot, reconnecting }: RoomUpdate) {
  if (!snapshot || slot === undefined ||
      (snapshot.race.phase !== 'practice' && snapshot.race.phase !== 'finished')) {
    raceSetupPanel.hidden = true
    readyButton.hidden = true
    return undefined
  }
  const { setup } = snapshot.race
  if (raceSetupPanel.hidden) raceSetupPanel.hidden = false

  const rotate = needsLandscape(setup.mode)
  const localReady = slot !== undefined && setup.ready.includes(slot)
  if (!rotate || !localReady) orientationWithdrawal = undefined
  if (rotate && localReady && orientationWithdrawal !== setup.revision) {
    room?.updateRaceSetup(setup.revision, { action: 'ready', ready: false })
    orientationWithdrawal = setup.revision
  }

  if (expectedSetupRevision !== undefined && expectedSetupRevision !== setup.revision) expectedSetupRevision = undefined
  const finished = snapshot.race.phase === 'finished'
  const driverAway = snapshot.players.some(player => player.reconnecting)
  readyButton.hidden = rotate || slot === 0 || finished || snapshot.players.length < 2
  readyButton.disabled = rotate || !!reconnecting
  rotateReady.hidden = !rotate || finished
  if (readyButton.getAttribute('aria-pressed') !== String(localReady)) {
    readyButton.setAttribute('aria-pressed', String(localReady))
  }
  const readyLabel = localReady ? 'Cancel ready' : 'Ready up'
  if (readyButton.textContent !== readyLabel) readyButton.textContent = readyLabel
  const host = slot === 0
  const stage = host ? setupStage : 2
  stages.hidden = finished
  modeCards.hidden = stage !== 0 || !host
  trackCards.hidden = stage !== 1 || !host
  setupStep.textContent = ['1 of 3 · Race mode','2 of 3 · Track','3 of 3 · Starting grid'][stage]
  const selectedTrack = courses[setup.track ?? defaultCourse]
  gridArt.hidden = finished || stage !== 2
  if (selectedTrack.id !== gridTrack) {
    gridTrack = selectedTrack.id
    gridArt.replaceChildren(courseCardArt(selectedTrack))
  }
  modeRule.hidden = stage !== 2
  modeRule.textContent = (setup.mode === 'elimination' ? 'Elimination' : 'Lap Race') + ' · ' + selectedTrack.name
  previousStage.hidden = !host || stage === 0
  nextStage.hidden = !host || stage === 2
  nextStage.disabled = expectedSetupRevision !== undefined || !!reconnecting
  nextStage.textContent = stage === 0 ? 'Choose track' : 'Review starting grid'
  for (const card of [...modeChoices,...trackChoices]) {
    const selected = card.dataset.mode === setup.mode || card.dataset.track === (setup.track ?? defaultCourse)
    card.setAttribute('aria-pressed', String(selected))
    card.disabled = !!reconnecting || expectedSetupRevision !== undefined
  }
  const allGuestsReady = snapshot.players.length >= 2 &&
    snapshot.players.every(player => player.slot === 0 || setup.ready.includes(player.slot))
  startRace.hidden = finished ? rotate || localReady : slot !== 0 || stage !== 2 || rotate
  startRace.disabled = startRace.hidden || (!finished && !allGuestsReady) || driverAway || !!reconnecting
  startRace.textContent = finished ? (setup.ready.length ? 'Accept rematch' : 'Rematch') : 'Start race'
  return setup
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
  if (!previous || !current || current.phase !== previous.phase) modeChanged = false
  else if (current.setup.mode !== previous.setup.mode) modeChanged = true
  lastRoomUpdate = update
  const { message, snapshot, slot } = update
  voiceButton.hidden = slot === undefined
  if (current?.phase === 'practice' && previous?.phase !== 'practice') setupStage = 0
  const setup = renderRaceSetup(update)
  const sittingOut = snapshot?.race.mode === 'elimination' && slot !== undefined && isDriverOut(snapshot.race, slot)
  const locked = !!update.reconnecting || snapshot?.race.phase !== 'racing' || sittingOut
  gameShell.classList.toggle('spectating', !!sittingOut)
  if (locked !== gridLocked) {
    gridLocked = locked
    if (locked) clearControls()
  }
  const raceInProgress = snapshot?.race.phase === 'countdown' || snapshot?.race.phase === 'racing'
  if (current?.phase === 'racing' && previous?.phase !== 'racing') identifyUntil = performance.now() + 2200
  gameShell.classList.toggle('driving', raceInProgress)
  if (previous?.phase !== 'countdown' && current?.phase === 'countdown') {
    gameShell.classList.remove('keyboard-help-faded')
  }
  const rotate = raceInProgress ? needsLandscape(snapshot?.race.mode)
    : !!snapshot && snapshot.players.length >= 2 && needsLandscape(snapshot.race.setup.mode)
  const phase = snapshot?.race.phase
  editDriverName.hidden = phase !== 'practice' || slot === undefined
  editDriverName.disabled = !!update.reconnecting
  if (room && driverPrompt.open && editDriverName.hidden) driverPrompt.close()
  const finished = phase === 'finished'
  const players = snapshot?.players ?? []
  const finishPosition = slot === undefined ? -1 : snapshot?.race.order.indexOf(slot) ?? -1
  let result = ''
  if (finished) {
    const place = ['1st', '2nd', '3rd', '4th'][finishPosition]
    result = finishPosition === 0 ? 'You won!' : snapshot?.race.mode === 'elimination'
      ? 'You were eliminated' : place ? 'You finished ' + place : 'Race finished'
  }
  const panel = !snapshot || phase === 'practice' || finished
  gameShell.classList.toggle('room-panel-open', panel)
  lobbyHeading.hidden = !panel
  panelTitle.textContent = finished ? 'Race results' : 'Race lobby'
  resultActions.hidden = !finished
  backLobby.disabled = !!update.reconnecting
  shareMetrics.hidden = !finished || !room?.metricsReport
  if (!finished) {
    metricsFeedback.hidden = true
  }
  leaveRoom.hidden = !panel
  leaveRace.hidden = !raceInProgress
  if (!raceInProgress && leavePrompt.open) leavePrompt.close('stay')
  hud.classList.toggle('pit-panel', panel)
  hud.classList.toggle('results', finished)
  let note = ''
  if (setup && slot !== undefined) {
    const pending = players.filter(player => !setup.ready.includes(player.slot))
    const returned = players.find(player => player.slot === setup.returnedBy)
    const requester = players.find(player => setup.ready.includes(player.slot))
    if (!update.reconnecting && players.some(player => player.reconnecting)) note = 'Waiting for a driver to reconnect'
    else if (rotate && (slot === 0 || finished)) note = 'Rotate to landscape for Elimination'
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
  const status = update.reconnecting ? message ?? '' : rotate && raceInProgress ? 'Rotate to landscape for Elimination' : result || (phase === 'practice' && slot !== 0 && !players.some(player => player.slot === 0) ? 'Waiting for the host to rejoin' : message) || ''
  if (roomStatus.textContent !== status) roomStatus.textContent = status
  const race = snapshot?.race
  const ranked = finished || (phase === 'racing' && race?.mode === 'laps')
  const sorted = [...players]
  if (finished && race) sorted.sort((a, b) => race.order.indexOf(a.slot) - race.order.indexOf(b.slot))
  else if (!ranked) sorted.sort((a, b) => a.slot - b.slot)
  const roster = sorted.map((player, index) => ({
    rank: ranked ? index + 1 : undefined,
    reconnecting: player.reconnecting,
    sittingOut: race?.mode === 'elimination' && race.phase === 'racing' && isDriverOut(race, player.slot),
    name: player.name ?? `Driver ${player.slot + 1}`,
    lives: race?.lives?.[player.slot],
    slot: player.slot,
    ready: setup?.ready.includes(player.slot),
    remote: player.slot !== slot,
    host: player.slot === 0,
    lap: race?.mode === 'laps' && (race.phase === 'racing' || race.phase === 'finished')
      ? Math.min(player.laps + 1, raceLaps) : undefined,
  }))
  const rosterKey = JSON.stringify([!!setup, finished, roster])
  drivers.classList.toggle('setup-grid-hidden', phase === 'practice' && slot === 0 && setupStage < 2)
  if (rosterKey !== lastRoster) {
    const readyFocused = document.activeElement === readyButton
    lastRoster = rosterKey
    drivers.hidden = roster.length === 0
    drivers.replaceChildren(...roster.map(({ name, slot: driverSlot, ready, remote, host, lap, lives, rank, reconnecting, sittingOut }) => {
      const row = document.createElement('li')
      row.innerHTML = carIcon
      row.style.setProperty('--driver-colour', carColours[driverSlot])
      if (roster.length > 2) {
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
      row.append(label)
      if (!remote) {
        const you = document.createElement('span')
        you.className = 'you'
        you.textContent = 'You'
        row.append(you)
      }
      if (reconnecting) {
        const status = document.createElement('span')
        status.className = 'driver-detail'
        status.textContent = 'Reconnecting'
        row.append(status)
      }
      if (setup && !finished) {
        if (host) {
          const badge = document.createElement('span')
          badge.className = 'you'
          badge.textContent = 'Host'
          row.append(badge)
        } else if (remote) {
          const status = document.createElement('span')
          status.className = 'driver-detail driver-ready-status'
          status.textContent = ready ? 'Ready' : 'Not ready'
          row.append(status)
        } else row.append(readyButton, rotateReady)
      }
      if (lives !== undefined) {
        const detail = document.createElement('span')
        detail.className = 'driver-detail lives'
        detail.textContent = `${lives}/${startingLives} lives`
        if (sittingOut) row.classList.add('driver-out')
        row.append(detail)
      }
      if (lap !== undefined) {
        const detail = document.createElement('span')
        detail.className = 'driver-detail'
        detail.textContent = `Lap ${lap}/${raceLaps}`
        row.append(detail)
      }
      return row
    }))
    if (readyFocused && setup && !readyButton.disabled) readyButton.focus()
  }

  const inviting = phase === 'practice' && slot === 0 && players.length < maxDrivers
  const inviteParent = inviting ? lobbyInvite : roomControls
  if (shareButton.parentElement !== inviteParent) inviteParent.prepend(shareButton)
  shareButton.hidden = !inviting
  if (shareButton.hidden) {
    shareOptions.hidden = true
    shareButton.setAttribute('aria-expanded', 'false')
  }
}

async function sharePlaytestMetrics() {
  const report = room?.metricsReport
  if (!report) return
  const text = 'Tabletop Rally playtest metrics\n' + report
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
    download.download = 'tabletop-rally-metrics.txt'
    download.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    metricsFeedback.textContent = 'Metrics download started'
  }
  metricsFeedback.hidden = lastRoomUpdate.snapshot?.race.phase !== 'finished'
}

function configureSharing(url: string) {
  shareButton.hidden = false
  const feedback = document.querySelector<HTMLElement>('#share-feedback')!
  const data = { title: 'Tabletop Rally', text: 'Join my Tabletop Rally room', url }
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
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
const keys = new Set<string>()
const driveButtons = bindDrivingButtons()
let resetRequested = false

if (location.protocol === 'http:' || location.protocol === 'https:') {
  roomControls.hidden = false
  createRoom.addEventListener('click', () => {
    const random = crypto.getRandomValues(new Uint8Array(8))
    const code = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('')
    pageUrl.hash = 'create'
    pageUrl.searchParams.set('room', code)
    navigateTo(pageUrl)
  })
  if (roomCode !== null && roomCodePattern.test(roomCode)) {
    createRoom.hidden = true
    const creating = pageUrl.hash === '#create'
    pageUrl.hash = ''
    history.replaceState(null, '', pageUrl)
    configureSharing(pageUrl.href)
    leaveRoom.hidden = false
    pageUrl.searchParams.delete('room')
    leaveRoom.href = pageUrl.href
    gameShell.classList.add('room-active')
    document.querySelector<HTMLElement>('#game-title')!.hidden = true
    hud.append(leaveRoom)
    leaveRoom.addEventListener('click', event => {
      if (event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) room?.leave()
    })
    leaveRace.addEventListener('click', () => {
      clearControls()
      leavePrompt.returnValue = 'stay'
      leavePrompt.showModal()
    })
    leavePrompt.addEventListener('close', () => {
      if (leavePrompt.returnValue !== 'leave') return
      room?.leave()
      navigateTo(leaveRoom.href)
    })
    lobbyInvite.append(shareOptions)
    backLobby.addEventListener('click', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      if (setup) room?.updateRaceSetup(setup.revision, { action: 'lobby' })
    })
    shareMetrics.addEventListener('click', sharePlaytestMetrics)

    nextStage.addEventListener('click', () => {
      setupStage=Math.min(2,setupStage+1)
      renderRoom(lastRoomUpdate)
    })
    previousStage.addEventListener('click', () => {
      setupStage=Math.max(0,setupStage-1)
      renderRoom(lastRoomUpdate)
    })
    for (const card of [...modeChoices,...trackChoices]) {
      card.addEventListener('click', () => {
        const setup=lastRoomUpdate.snapshot?.race.setup
        if (!setup || expectedSetupRevision !== undefined) return
        const { mode,track }=card.dataset
        if ((mode === 'laps' || mode === 'elimination') && mode !== setup.mode) {
          expectedSetupRevision=setup.revision
          room?.updateRaceSetup(setup.revision,{ action:'mode',mode })
        } else if (isCourseId(track) && track !== (setup.track ?? defaultCourse)) {
          expectedSetupRevision=setup.revision
          room?.updateRaceSetup(setup.revision,{ action:'track',track })
        }
        renderRoom(lastRoomUpdate)
      })
    }
    readyButton.addEventListener('click', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      const slot = lastRoomUpdate.slot
      if (!setup || slot === undefined || readyButton.disabled || needsLandscape(setup.mode)) return
      room?.updateRaceSetup(setup.revision, { action: 'ready', ready: !setup.ready.includes(slot) })
    })
    startRace.addEventListener('click', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      if (!setup || startRace.disabled || needsLandscape(setup.mode)) return
      room?.updateRaceSetup(setup.revision, { action: lastRoomUpdate.snapshot?.race.phase === 'finished' ? 'rematch' : 'start' })
    })
    portraitTouch.addEventListener('change', () => renderRoom(lastRoomUpdate))

    const nameKey = `rally-name:${roomCode}`
    let saved: string | null = null
    try { saved = sessionStorage.getItem(nameKey) } catch { /* Storage can be unavailable. */ }
    let driverName = parseDriverName(saved) ?? ''
    const nameInput = document.querySelector<HTMLInputElement>('#driver-name')!
    const title = document.querySelector<HTMLElement>('#driver-prompt-title')!
    const submit = document.querySelector<HTMLButtonElement>('#submit-driver-name')!
    const skip = document.querySelector<HTMLButtonElement>('#skip-driver-name')!
    const cancelEdit = document.querySelector<HTMLButtonElement>('#cancel-driver-edit')!
    const cancelJoin = document.querySelector<HTMLAnchorElement>('#cancel-join')!
    nameInput.maxLength = driverNameLimit
    cancelJoin.href = leaveRoom.href

    function openNameForm(editing: boolean) {
      title.textContent = editing ? 'Edit display name' : creating ? 'Create a room' : 'Join the race'
      submit.textContent = editing ? 'Save name' : creating ? 'Create room' : 'Join room'
      skip.textContent = creating ? 'Create as guest' : 'Join as guest'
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
      else room = new OnlineRoom(roomCode!, name, renderRoom, roomVoice)
    }

    editDriverName.addEventListener('click', () => openNameForm(true))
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
    if (driverName || saved === '') room = new OnlineRoom(roomCode, driverName, renderRoom)
    else openNameForm(false)
  } else if (roomCode !== null) {
    roomStatus.textContent = 'Invalid room link'
  }
}

if (!roomCode && !reviewingModels) {
  soloPicker.hidden = false
  soloPicker.addEventListener('click', () => {
    clearControls()
    soloTrackPrompt.showModal()
  })
  const soloChoices = Object.values(courses).map(createTrackCard)
  function showSoloSelection() {
    for (const card of soloChoices) card.setAttribute('aria-pressed', String(card.dataset.track === soloCourse))
    soloPicker.setAttribute('aria-label', 'Choose track. Current track: ' + courses[soloCourse].name)
  }
  for (const card of soloChoices) {
    card.addEventListener('click', () => {
      const track = card.dataset.track
      if (!isCourseId(track)) return
      if (track === 'desk' || track === 'games') {
        navigateTo(new URL(track === 'games' ? 'desk-drop-solo.html?track=games' : 'desk-drop-solo.html', pageUrl))
        return
      }
      soloCourse = track
      showSoloSelection()
      soloTrackPrompt.close()
    })
  }
  soloTrackCards.append(...soloChoices)
  showSoloSelection()
  if (pageUrl.searchParams.get('chooseTrack') === '1') soloTrackPrompt.showModal()
}

window.addEventListener('keydown', (event) => {
  if (event.isComposing || leavePrompt.open || soloTrackPrompt.open || driverPrompt.open || voiceDialog.open) return
  if (event.code === 'Escape' && !event.repeat && !leaveRace.hidden) {
    event.preventDefault()
    leaveRace.click()
    return
  }
  if (event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement || event.target instanceof HTMLTextAreaElement) return
  if (keyActions.has(event.code)) {
    event.preventDefault()
    if (!gridLocked && !event.repeat) keys.add(event.code)
  }
  if (event.code === 'KeyR' && !event.repeat && !gridLocked) resetRequested = true
})
window.addEventListener('keyup', (event) => keys.delete(event.code))

for (const eventName of ['selectstart', 'contextmenu', 'dragstart']) {
  document.addEventListener(eventName, event => {
    if (event.target instanceof Element && event.target.closest('#game')) event.preventDefault()
  })
}

function clearControls() {
  resetRequested = false
  keys.clear()
  driveButtons.clear()
  room?.releaseControls()
}
window.addEventListener('blur', clearControls)
window.addEventListener('pagehide', clearControls)
document.addEventListener('fullscreenchange', clearControls)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearControls()
})

class Workshop extends Phaser.Scene {
  private course: Course = courses[defaultCourse]
  private car = createCar()
  private art: Phaser.GameObjects.Image[] = []
  private drawnPose?: { x:number;y:number }
  private accumulated = 0
  private soloSafeSample = 12
  private soloBoostCooldown = 0
  private sharedCameraActive = false
  private gridLights!: Phaser.GameObjects.Graphics
  private lastLight = 0
  private followedSlot?: number
  private models!: ModelCar[]
  private deskCanvas?: HTMLCanvasElement
  private deskMarker?: HTMLElement
  private deskDraw?: Awaited<ReturnType<typeof deskRoomRenderer>>
  private deskShared = false
  private spatialTrack?: 'desk' | 'games'
  private spatialViews = new Map<'desk' | 'games', {
    canvas: HTMLCanvasElement; draw?: Awaited<ReturnType<typeof deskRoomRenderer>>
  }>()

  preload() {
    loadCars(this)
    loadWorkshop(this)
    loadDeskDrop(this)
  }

  create() {
    this.drawTrack()
    this.models = Array.from({ length: maxDrivers }, (_, slot) => new ModelCar(this, slot))
    this.models.forEach((model, slot) => model.draw(slot === 1 ? this.car : undefined))
    const lights = groundPoint(this.car.x + 18, this.car.y - 61)
    this.gridLights = this.add.graphics().setPosition(lights.x, lights.y).setRotation(yaw).setDepth(10)
    this.followLocalCar()

    const resize = () => {
      const { clientWidth: width, clientHeight: height } = gameArea
      if (!width || !height) return
      if (this.scale.width !== width || this.scale.height !== height) this.scale.resize(width, height)
      this.fitCamera(this.scale.gameSize)
      if (this.deskCanvas && !this.deskCanvas.hidden) this.fitDesk()
    }
    const observer = new ResizeObserver(resize)
    observer.observe(gameArea)
    resize()
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => observer.disconnect())
    this.game.events.once(Phaser.Core.Events.POST_RENDER, finishLoading)
  }

  private drawTrack() {
    for (const object of this.art) object.destroy()
    const old = this.textures.getTextureKeys().find(key=>key.startsWith('course-') || key === 'workshop')
    if (old) this.textures.remove(old)
    if (this.course.open) this.art = [drawCourseArt(this,this.course)]
    else {
      const first = this.children.list.length
      drawWorkshop(this).setRotation(yaw)
      this.art = this.children.list.slice(first) as Phaser.GameObjects.Image[]
    }
  }

  private fitCamera(size: Phaser.Structs.Size) {
    const camera = this.cameras.main
    const followZoom = Math.max(size.width / this.course.size.width, size.height / (this.course.size.height * groundScale),
      Phaser.Math.Clamp(size.width / 640, 0.83, 1.32))
    if (this.sharedCameraActive) {
      const zoom = Math.min(size.width / sharedView.width, size.height / sharedView.height, followZoom * 0.85 * (1120 / sharedView.width))
      const width = sharedView.width * zoom
      const height = sharedView.height * zoom
      const left = (size.width - width) / 2
      const top = (size.height - height) / 2
      camera.setViewport(left, top, width, height)
      camera.setZoom(zoom, zoom * groundScale)
      camera.setBackgroundColor('#594233')
      Object.assign(eliminationFrame.style, {
        left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
      })
      eliminationFrame.hidden = false
    } else {
      camera.setViewport(0, 0, size.width, size.height)
      camera.setZoom(followZoom, followZoom * groundScale)
      camera.setBackgroundColor('#a97651')
      eliminationFrame.hidden = true
    }
  }

  private followLocalCar() {
    const target = this.models[lastRoomUpdate.slot ?? 1].surface
    const camera = this.cameras.main
    camera.centerOn(target.x, target.y)
    camera.startFollow(target, false, 0.16, 0.16)
  }

  private updateCamera(view?: { x: number; y: number }) {
    const camera = this.cameras.main
    if (!!view !== this.sharedCameraActive) {
      this.sharedCameraActive = !!view
      if (view) {
        camera.stopFollow().removeBounds()
      } else {
        this.followLocalCar()
      }
      this.fitCamera(this.scale.gameSize)
    }
    if (view) {
      const centre = groundPoint(view.x, view.y)
      camera.centerOn(centre.x, centre.y)
    }
  }

  private celebrating = false
  private celebrateFlatRace(effect: ReturnType<typeof victoryCamera>) {
    const camera = this.cameras.main
    if (effect) {
      const from = this.models[lastRoomUpdate.slot ?? 1].surface
      const shared = lastRoomUpdate.snapshot?.race.camera
      const centre = this.sharedCameraActive && shared ? groundPoint(shared.x, shared.y) : from
      const driver = this.models[effect.slot].surface
      const start = effect.pose ? groundPoint(effect.pose.camera.x, effect.pose.camera.y) : centre
      const pose = effect.pose && projectedPosition(this.course, effect.pose.car.x, effect.pose.car.y, effect.pose.car.z)
      const winner = pose ? groundPoint(pose.x, pose.y) : driver
      const focus = (axis: 'x' | 'y') =>
        Phaser.Math.Linear(Phaser.Math.Linear(start[axis], winner[axis], effect.push), centre[axis], effect.pull)
      this.fitCamera(this.scale.gameSize)
      camera.stopFollow()
        .centerOn(focus('x'), focus('y'))
        .setZoom(camera.zoomX * effect.zoom, camera.zoomY * effect.zoom)
        .setRotation(effect.orbit * .75)
      this.celebrating = true
    } else if (this.celebrating) {
      camera.setRotation(0)
      this.fitCamera(this.scale.gameSize)
      if (!this.sharedCameraActive) this.followLocalCar()
      this.celebrating = false
    }
  }

  private showDesk(track?: 'desk' | 'games') {
    if (this.spatialTrack === track) return
    if (this.deskCanvas) this.deskCanvas.hidden = true
    if (this.deskMarker) this.deskMarker.hidden = true
    this.spatialTrack = track
    this.deskDraw = undefined
    this.deskCanvas = undefined
    if (track) {
      let view = this.spatialViews.get(track)
      if (!view) {
        const canvas = document.createElement('canvas')
        canvas.className = 'desk-room-canvas'
        gameArea.append(canvas)
        if (!this.deskMarker) {
          this.deskMarker = document.createElement('span')
          this.deskMarker.className = 'local-car-marker'
          this.deskMarker.textContent = 'YOU'
          this.deskMarker.hidden = true
          this.deskMarker.setAttribute('aria-hidden','true')
          gameArea.append(this.deskMarker)
        }
        const entry: { canvas: HTMLCanvasElement; draw?: Awaited<ReturnType<typeof deskRoomRenderer>> } = { canvas }
        this.spatialViews.set(track,entry)
        view = entry
        const colours = carColours.map(colour=>parseInt(colour.slice(1),16))
        const load = track === 'desk'
          ? import('./desk-drop-room-render.ts').then(({deskRoomRenderer})=>deskRoomRenderer(canvas,colours))
          : import('./checkmate-render.ts').then(({checkmateRoomRenderer})=>checkmateRoomRenderer(canvas,colours))
        void load.then(draw=>{
          entry.draw = draw
          if (this.spatialTrack === track) this.deskDraw = draw
        }).catch(error=>{
          console.error(error)
          canvas.dataset.failed='true'
        })
      }
      this.deskCanvas = view.canvas
      this.deskDraw = view.draw
      this.deskCanvas.hidden = false
    }
    gameArea.classList.toggle('loading-desk', !!track && !this.deskDraw && !this.deskCanvas?.dataset.failed)
    this.cameras.main.visible = !track
    gameArea.setAttribute('aria-label',track ? courses[track].name+' circuit' : 'Top-down racing circuit')
    if (track) this.fitDesk()
    else this.fitCamera(this.scale.gameSize)
  }

  private fitDesk() {
    if (!this.deskCanvas) return
    const { width, height } = this.scale.gameSize
    const zoom = Math.min(width / deskSharedView.width, height / deskSharedView.height)
    const w = this.deskShared ? zoom * deskSharedView.width : width
    const h = this.deskShared ? zoom * deskSharedView.height : height
    const frame = { left: `${(width - w) / 2}px`, top: `${(height - h) / 2}px`,
      width: `${w}px`, height: `${h}px` }
    Object.assign(this.deskCanvas.style, frame)
    Object.assign(eliminationFrame.style, frame)
    eliminationFrame.hidden = !this.deskShared
  }

  update(_time: number, delta: number) {
    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[keyActions.get(key)!] = true
    driveButtons.apply(controls, !gridLocked)
    if (!gridLocked && (controls.gas || controls.brake)) gameShell.classList.add('keyboard-help-faded')
    const track3d = lastRoomUpdate.snapshot?.race.setup.track
    const desk = room && lastRoomUpdate.snapshot?.deskProps !== undefined && (track3d === 'desk' || track3d === 'games') ? track3d : undefined
    const racePhase = lastRoomUpdate.snapshot?.race.phase
    const identify = racePhase === 'countdown' || (racePhase === 'racing' && performance.now() < identifyUntil)
    this.showDesk(desk)
    if (room && desk) {
      const failed = this.deskCanvas?.dataset.failed
      const slot = lastRoomUpdate.slot
      if (failed) {
        gameArea.classList.remove('loading-desk')
        roomStatus.textContent = courses[desk].name + ' could not load. Check that WebGL 2 is enabled.'
      }
      if (this.deskDraw && !failed) room.sendControls(controls, resetRequested)
      resetRequested = false
      const frame = room.frame(delta)
      const shared = (frame?.camera ?? lastRoomUpdate.snapshot?.race.camera)?.z !== undefined
      if (shared !== this.deskShared) {
        this.deskShared = shared
        this.fitDesk()
      }
      if (frame && slot !== undefined && this.deskDraw) {
        const marker = this.deskDraw(frame, slot, delta, identify)
        if (this.deskMarker && this.deskCanvas) {
          this.deskMarker.hidden = !marker
          if (marker) {
            this.deskMarker.style.left = (this.deskCanvas.offsetLeft + marker.x) + 'px'
            this.deskMarker.style.top = (this.deskCanvas.offsetTop + marker.y) + 'px'
          }
        }
        gameArea.classList.remove('loading-desk')
      } else if (this.deskMarker) this.deskMarker.hidden = true
      return
    }
    const track = room ? lastRoomUpdate.snapshot?.race.setup.track ?? defaultCourse : soloCourse
    if (track !== this.course.id) {
      this.course=courses[track]
      this.drawTrack()
      this.drawnPose=undefined
      this.fitCamera(this.scale.gameSize)
      if (!room) {
        resetRequested = true
        gameShell.classList.remove('keyboard-help-faded')
      }
    }
    if (resetRequested && !room) {
      this.car = createCar(this.course)
      this.accumulated = 0
      this.soloSafeSample = this.course.id === 'desk' ? 0 : 12
      this.soloBoostCooldown = 0
      this.models[1].draw({ ...this.car, ...projectedPosition(this.course, this.car.x, this.car.y, this.car.z) })
      resetRequested = false
      this.followLocalCar()
      return
    }

    if (room) {
      room.sendControls(controls, resetRequested)
      resetRequested = false
      const frame = room.frame(delta)
      const snapshot = lastRoomUpdate.snapshot
      const showNumbers = (snapshot?.players.length ?? 0) > 2
      const race = snapshot?.race
      const victory = victoryCamera()
      const hold = victory?.pose && !victory.showGrid ? victory : undefined
      this.models.forEach((model, slot) => {
        const player=snapshot?.players.find(player=>player.slot===slot)
        const car=hold && slot === hold.slot ? hold.pose?.car : frame?.cars[slot]
        const visible=car && (hold ? slot === hold.slot
          : !player?.inPortal && !(race?.mode === 'elimination' && isDriverOut(race,slot)))
        if (!visible) { model.draw(undefined); return }
        const pose = projectedPosition(this.course,car.x,car.y,car.z)
        model.draw({ ...car,...pose },showNumbers, identify && !victory && slot === lastRoomUpdate.slot)
        if (slot === lastRoomUpdate.slot && !frame?.camera) {
          if (this.drawnPose && Math.hypot(pose.x-this.drawnPose.x,pose.y-this.drawnPose.y)>125) this.followLocalCar()
          this.drawnPose=pose
        }
      })
      if (lastRoomUpdate.slot !== this.followedSlot) {
        this.followedSlot = lastRoomUpdate.slot
        if (!this.sharedCameraActive) this.followLocalCar()
      }
      this.updateCamera(frame?.camera)
      this.celebrateFlatRace(victory)
      this.gridLights.setVisible(!this.course.open)
    } else {
      this.accumulated += Math.min(delta / 1000, 0.1)
      let relocated = false
      while (this.accumulated >= fixedStep) {
        relocated = this.stepSolo(controls) || relocated
        this.accumulated -= fixedStep
      }
      this.models[1].draw({ ...this.car, ...projectedPosition(this.course, this.car.x, this.car.y, this.car.z) })
      if (relocated) this.followLocalCar()
    }
    this.updateLights()
  }

  private stepSolo(controls: Controls) {
    const { car, course } = this
    stepCar(car, controls, course)
    if (!course.open) return false
    if (course.id === 'desk') {
      if (deskCrashed(car)) {
        const pose=course.pose(this.soloSafeSample)
        this.car={...pose,vx:0,vy:0,z:deskSurface(pose.x,pose.y)?.height}
        return true
      }
      const location=course.locate(car.x,car.y)
      if (deskGrounded(car,true) && location.distance<18) this.soloSafeSample=location.sample
      return false
    }

    this.soloBoostCooldown -= fixedStep
    const boost = course.boost
    if (boost && this.soloBoostCooldown <= 0 && Math.hypot(car.x - boost.x, car.y - boost.y) < boost.radius) {
      car.vx += Math.cos(car.heading) * 165
      car.vy += Math.sin(car.heading) * 165
      this.soloBoostCooldown = 3
    }
    const portal = course.portal
    const entrance = portal && course.pose(portal.entrance)
    if (portal && entrance && Math.hypot(car.x - entrance.x, car.y - entrance.y) < 32) {
      this.soloSafeSample = portal.exit + 1.5
      this.car = { ...course.pose(this.soloSafeSample), vx: 0, vy: 0 }
      return true
    }
    const location = course.locate(car.x, car.y)
    if (isPastRoad(course, location, 112)) {
      this.car = { ...course.pose(this.soloSafeSample), vx: 0, vy: 0 }
      return true
    }
    if (location.distance < course.widthAt(location.sample) - 10) this.soloSafeSample = location.sample
    return false
  }

  private updateLights() {
    const state = lastRoomUpdate.snapshot?.race.roundWinner === undefined ? room?.startLight ?? 0 : 0
    if (state === this.lastLight) return
    this.lastLight = state
    const lights = this.gridLights.clear()
    if (!state) return
    lights.fillStyle(0x171512, .4).fillRoundedRect(-39, -12, 81, 29, 8)
    for (let height = 0; height <= 7; height++) {
      lights.fillStyle(height < 4 ? 0x343439 : 0x5b5a55)
        .fillRoundedRect(-38 - height, -13 - height, 76, 26, 7)
    }
    lights.fillStyle(0x202629).fillRoundedRect(-43, -18, 72, 22, 6)
    for (let i = 0; i < 4; i++) {
      const on = state === 4 ? i === 3 : i < 4 - state
      const x = -34 + i * 18
      lights.fillStyle(0x111618).fillCircle(x + 1, -6, 7)
        .fillStyle(on ? (i === 3 ? 0x6cff94 : 0xff5057) : 0x555b5d)
        .fillCircle(x, -7, 5.5)
        .fillStyle(0xf7eacb, on ? .65 : .22).fillCircle(x - 1.5, -8.5, 1.5)
    }
  }
}

if (reviewingModels) {
  openModelReview(pageUrl)
  finishLoading()
} else {
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: 'game',
    backgroundColor: surround,
    scale: { mode: Phaser.Scale.NONE },
    scene: Workshop,
  })
}

