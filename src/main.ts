import { bindFollow } from './follow-finger.ts'
import { countdownAudio, driveAudio, roomAudio, stopDriving, enableAudio, setMix, setVoice } from './audio.ts'
import { chooseModel, driver, mix, settings } from './profile.ts'
import { carMenu, savedCar } from './garage/car-menu.ts'
import { garageCars } from './garage/cars.ts'
import { courseMap } from './garage/course-map.ts'
import { newRoomUrl, soloTrack } from './launch.ts'
import { courses, defaultCourse, isCourseId } from './courses.ts'
import type { Course } from './courses.ts'
import { courseCardArt } from './course-art.ts'
import type { Controls, DigitalControl } from './driving.ts'
import { bindDrivingButtons } from './driving-buttons.ts'
import { OnlineRoom } from './online-room.ts'
import { RoomVoice } from './room-voice.ts'
import type { RoomUpdate } from './online-room.ts'
import { driverNameLimit, isDriverOut, parseDriverName, raceLaps, startingLivesFor, maxStartingLives, maxDrivers, roomCodePattern } from './room-protocol.ts'
import './style.css'
import './garage/garage-ui.css'
import type { garageRoomRenderer } from './garage/garage-room-render.ts'
import { deskSharedView, fitSharedView } from './track-camera.ts'
import type { SharedView } from './track-camera.ts'
import { finishLoading, navigateTo, startupError } from './loading-screen.ts'
import { applyPracticeDefaults, practiceRtt } from './solo-network.ts'
import { presentWin } from './race-celebration.ts'

const carColours = ['#65c7ff', '#ffa948', '#a9ce64', '#ac9bee']
const pageUrl = new URL(location.href)
if (import.meta.env.DEV && import.meta.env.MODE === 'network') {
  applyPracticeDefaults(pageUrl)
  if (pageUrl.href !== location.href) history.replaceState(history.state, '', pageUrl)
}
const roomCode = pageUrl.searchParams.get('room')
const rtt = practiceRtt(pageUrl, import.meta.env.DEV)
const roomControls = document.querySelector<HTMLElement>('#room-controls')!
const roomStatus = document.querySelector<HTMLElement>('#room-status')!
const drivers = document.querySelector<HTMLUListElement>('#drivers')!
const driverPrompt = document.querySelector<HTMLDialogElement>('#driver-prompt')!
const carToggle = document.querySelector<HTMLButtonElement>('#car-toggle')!
const editDriverName = document.querySelector<HTMLButtonElement>('#edit-driver-name')!
const createRoom = document.querySelector<HTMLButtonElement>('#create-room')!
const shareButton = document.querySelector<HTMLButtonElement>('#share-room')!
const shareOptions = document.querySelector<HTMLElement>('#share-options')!
const gameShell = document.querySelector<HTMLElement>('main')!
const gameArea = document.querySelector<HTMLElement>('#game')!
const gameplayViewport = () => ({ width: gameArea.clientWidth, height: gameArea.clientHeight })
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
const soloCourse = roomCode ? defaultCourse : soloTrack(pageUrl.searchParams.get('track'))
if (!roomCode) gameArea.setAttribute('aria-label', courses[soloCourse].name + ' circuit')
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
  slot => lastRoomUpdate.snapshot?.players.find(player => player.slot === slot)?.name ?? `Driver ${slot + 1}`, setVoice)
voiceButton.addEventListener('click', () => clearControls())
let identifyUntil = 0
const raceSetupPanel = document.querySelector<HTMLElement>('#race-setup')!
const readyButton = document.querySelector<HTMLButtonElement>('#confirm-ready')!
const eliminationFrame = document.querySelector<HTMLElement>('#elimination-frame')!

const panelTitle = document.querySelector<HTMLElement>('#panel-title')!
const raceTools = document.querySelector<HTMLElement>('#race-tools')!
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

  const localReady = setup.ready.includes(slot)

  if (expectedSetupRevision !== undefined && expectedSetupRevision !== setup.revision) expectedSetupRevision = undefined
  const finished = snapshot.race.phase === 'finished'
  const driverAway = snapshot.players.some(player => player.reconnecting)
  readyButton.hidden = slot === 0 || finished || snapshot.players.length < 2
  readyButton.disabled = !!reconnecting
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
  startRace.hidden = finished ? localReady : slot !== 0 || stage !== 2
  startRace.disabled = startRace.hidden || expectedSetupRevision !== undefined || (!finished && !allGuestsReady) || driverAway || !!reconnecting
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
  if (current?.phase === 'countdown' && (previous?.phase !== 'countdown' || previous.countdown !== current.countdown)) countdownAudio(false)
  if (previous?.phase === 'countdown' && current?.phase === 'racing') countdownAudio(true)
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
  if (previous?.phase !== 'countdown' && current?.phase === 'countdown') {
    gameShell.classList.remove('keyboard-help-faded')
  }
  const phase = snapshot?.race.phase
  editDriverName.hidden = phase !== 'practice' || slot === undefined
  editDriverName.disabled = !!update.reconnecting
  carToggle.hidden = editDriverName.hidden
  if (carToggle.hidden && !document.querySelector<HTMLElement>('#car-menu')!.hidden) carToggle.click()
  carToggle.disabled = editDriverName.disabled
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
  const toolsParent = panel ? lobbyHeading : gameShell
  if (raceTools.parentElement !== toolsParent) toolsParent.append(raceTools)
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
  const status = update.reconnecting ? message ?? '' : result || (phase === 'practice' && slot !== 0 && !players.some(player => player.slot === 0) ? 'Waiting for the host to rejoin' : message) || ''
  if (roomStatus.textContent !== status) roomStatus.textContent = status
  const race = snapshot?.race
  const ranked = finished || (phase === 'racing' && race?.mode === 'laps')
  const sorted = [...players]
  if (finished && race) sorted.sort((a, b) => race.order.indexOf(a.slot) - race.order.indexOf(b.slot))
  else if (!ranked) sorted.sort((a, b) => a.slot - b.slot)
  const showLifeSetup = phase === 'practice' && setup?.mode === 'elimination'
  const editLifeSetup = showLifeSetup && slot === 0
  const roster = sorted.map((player, index) => ({
    rank: ranked ? index + 1 : undefined,
    reconnecting: player.reconnecting,
    sittingOut: race?.mode === 'elimination' && race.phase === 'racing' && isDriverOut(race, player.slot),
    name: player.name ?? `Driver ${player.slot + 1}`,
    lives: race?.lives?.[player.slot],
    initialLives: race ? startingLivesFor(race.setup, player.slot) : undefined,
    slot: player.slot,
    ready: setup?.ready.includes(player.slot),
    remote: player.slot !== slot,
    host: player.slot === 0,
    lap: race?.mode === 'laps' && (race.phase === 'racing' || race.phase === 'finished')
      ? Math.min(player.laps + 1, raceLaps) : undefined,
  }))
  const rosterKey = JSON.stringify([!!setup, finished, showLifeSetup, editLifeSetup, roster])
  drivers.classList.toggle('setup-grid-hidden', phase === 'practice' && slot === 0 && setupStage < 2)
  if (rosterKey !== lastRoster) {
    const readyFocused = document.activeElement === readyButton
    const focusedLifeSlot = (document.activeElement as HTMLSelectElement | null)?.dataset.lifeSlot
    lastRoster = rosterKey
    drivers.hidden = roster.length === 0
    drivers.replaceChildren(...roster.map(({ name, slot: driverSlot, ready, remote, host, lap, lives, initialLives, rank, reconnecting, sittingOut }) => {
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
        } else row.append(readyButton)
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
      return row
    }))
    if (readyFocused && setup && !readyButton.disabled) readyButton.focus()
    if (focusedLifeSlot !== undefined) drivers.querySelector<HTMLSelectElement>(`select[data-life-slot="${focusedLifeSlot}"]`)?.focus()
  }

  for (const select of drivers.querySelectorAll<HTMLSelectElement>('select[data-life-slot]')) {
    select.disabled = !!update.reconnecting || expectedSetupRevision !== undefined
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
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ShiftLeft', 'boost'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
const keys = new Set<string>()
const driveButtons = bindDrivingButtons()
const follow = document.querySelector<HTMLInputElement>('#follow-finger')!
follow.checked = pageUrl.searchParams.get('controls') === 'follow'
const finger = bindFollow(gameArea, () => follow.checked && !gridLocked && !document.querySelector('dialog[open]'))
gameShell.classList.toggle('following', follow.checked)
follow.addEventListener('change', () => {
  clearControls()
  gameShell.classList.toggle('following', follow.checked)
  const url = new URL(location.href)
  if (follow.checked) url.searchParams.set('controls', 'follow')
  else url.searchParams.delete('controls')
  history.replaceState(null, '', url)
})
let resetRequested = false

if (location.protocol === 'http:' || location.protocol === 'https:') {
  roomControls.hidden = false
  createRoom.addEventListener('click', () => {
    const next = newRoomUrl(pageUrl, soloCourse)
    if (follow.checked) next.searchParams.set('controls', 'follow')
    navigateTo(next)
  })
  if (roomCode !== null && roomCodePattern.test(roomCode)) {
    createRoom.hidden = true
    const creating = pageUrl.hash === '#create'
    const requested = pageUrl.searchParams.get('track')
    const initialTrack = creating && isCourseId(requested) ? requested : undefined
    pageUrl.searchParams.delete('track')
    pageUrl.hash = ''
    history.replaceState(null, '', pageUrl)
    const invite = new URL(pageUrl)
    invite.searchParams.delete('controls')
    configureSharing(invite.href)
    leaveRoom.hidden = false
    pageUrl.searchParams.delete('room')
    leaveRoom.href = pageUrl.href
    gameShell.classList.add('room-active')
    document.querySelector<HTMLElement>('#game-title')!.hidden = true
    editDriverName.before(carToggle)
    gameShell.append(document.querySelector('#car-menu')!)
    carMenu(savedCar(), async model => { room?.setModel(garageCars.indexOf(model)) })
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
      if (leavePrompt.returnValue === 'lobby') return backLobby.click()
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
    drivers.addEventListener('change', event => {
      const select = event.target
      if (!(select instanceof HTMLSelectElement) || select.dataset.lifeSlot === undefined) return
      const snapshot = lastRoomUpdate.snapshot
      const setup = snapshot?.race.setup
      const driverSlot = Number(select.dataset.lifeSlot)
      const lives = Number(select.value)
      if (!setup || snapshot?.race.phase !== 'practice' || setup.mode !== 'elimination' ||
          lastRoomUpdate.slot !== 0 || select.disabled || expectedSetupRevision !== undefined ||
          !snapshot.players.some(player => player.slot === driverSlot) || lives === startingLivesFor(setup, driverSlot)) return
      expectedSetupRevision = setup.revision
      room?.updateRaceSetup(setup.revision, { action: 'lives', driverSlot, lives })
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
    nameInput.maxLength = driverNameLimit
    cancelJoin.href = leaveRoom.href

    function openNameForm(editing: boolean) {
      document.getElementById('join-settings')!.hidden = editing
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
      else room = new OnlineRoom(roomCode!, name, renderRoom, roomVoice, initialTrack, gameplayViewport)
    }

    document.getElementById('join-settings')!.onclick = () => {
      document.getElementById('settings-open')!.click()
      settingsPanel.addEventListener('close', () => {
        if (!driver) return
        chooseModel(driver.model)
        nameInput.value = driver.name
      }, { once: true })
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
    if (driverName || saved === '') room = new OnlineRoom(roomCode, driverName, renderRoom, roomVoice, initialTrack, gameplayViewport)
    else openNameForm(false)
  } else if (roomCode !== null) {
    roomStatus.textContent = 'Invalid room link'
  }
}

if (!roomCode) {
  gameShell.classList.add('solo-active')
  document.querySelector<HTMLElement>('.game-menu')!.hidden = false
  document.querySelector('#game-title h1')!.textContent = courses[soloCourse].name
  document.querySelector('#solo-recover')!.addEventListener('click', () => { resetRequested = true })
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
      const next = new URL('./?track=' + track, pageUrl)
      if (follow.checked) next.searchParams.set('controls', 'follow')
      if (rtt !== undefined) {
        next.searchParams.set('rtt', String(rtt))
        const metrics = pageUrl.searchParams.get('metrics')
        if (metrics !== null) next.searchParams.set('metrics', metrics)
      }
      navigateTo(next)
    })
  }
  soloTrackCards.append(...soloChoices)
  showSoloSelection()
  if (pageUrl.searchParams.get('chooseTrack') === '1') soloTrackPrompt.showModal()
}

window.addEventListener('keydown', (event) => {
  if (event.isComposing || settingsPanel.open || leavePrompt.open || soloTrackPrompt.open || driverPrompt.open || voiceDialog.open) return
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

function clearControls() {
  resetRequested = false
  keys.clear()
  driveButtons.clear()
  finger.clear()
  room?.releaseControls()
}
window.addEventListener('blur', clearControls)
window.addEventListener('pagehide', clearControls)
document.addEventListener('fullscreenchange', clearControls)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearControls()
})

const renderers = {
  garage: async () => (await import('./garage/garage-room-render.ts')).garageRoomRenderer,
  desk: async () => (await import('./office/office-room-render.ts')).officeRoomRenderer,
  games: async () => (await import('./games/games-room-render.ts')).gamesRoomRenderer,
  bathroom: async () => (await import('./bathroom/bathroom-room-render.ts')).bathroomRoomRenderer,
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
  private solo?: Awaited<ReturnType<typeof import('./solo-drive.ts').soloDrive>>
  private canvas?: HTMLCanvasElement
  private marker?: HTMLElement
  private draw?: Awaited<ReturnType<typeof garageRoomRenderer>>
  private spatialTrack?: Course['id']
  private spatialViews = new Map<Course['id'],{canvas:HTMLCanvasElement;draw?:Awaited<ReturnType<typeof garageRoomRenderer>>}>()
  private shared: SharedView | false = false
  constructor() {
    new ResizeObserver(() => { room?.reportViewport(); this.fitCanvas() }).observe(gameArea)
    if (rtt !== undefined) {
      this.time.textContent = rtt + ' ms'
      this.lap.textContent = 'Added RTT'
      document.querySelector('#game-title')!.setAttribute('aria-label', 'Solo network practice')
      carToggle.hidden = false
      carMenu(savedCar(), async model => { room?.setModel(garageCars.indexOf(model)) })
      const code = newRoomUrl(pageUrl, soloCourse).searchParams.get('room')!
      room = new OnlineRoom(code, '', update => {
        lastRoomUpdate = update
        const driving = update.snapshot && !update.reconnecting
        const skipped = update.snapshot?.garage?.skipped?.[update.slot ?? 0]
        this.status.textContent = driving && !skipped ? '' : update.message ?? ''
      }, undefined, soloCourse, gameplayViewport, rtt)
      finishLoading()
    } else if (!roomCode) {
      const canvas = document.createElement('canvas')
      canvas.className = 'desk-room-canvas'
      gameArea.append(canvas)
      this.showPlace = courseMap(courses[soloCourse].points)
      void import('./solo-drive.ts').then(({ soloDrive }) => soloDrive(canvas, soloCourse))
        .then(drive => { this.solo = drive })
        .catch(error => {
          console.error(error)
          this.status.textContent = startupError(canvas, courses[soloCourse].name)
          finishLoading()
        })
    } else finishLoading()
  }
  private showTrack(track: Course['id']|undefined) {
    const active=track!==undefined
    if(this.spatialTrack===track)return
    this.spatialTrack=track
    if(this.canvas)this.canvas.hidden=true
    if(this.marker)this.marker.hidden=true
    this.draw=undefined
    if(track){
      this.showPlace = courseMap(courses[track].points, carColours)
      let view=this.spatialViews.get(track)
      if(!view){
        const canvas=document.createElement('canvas')
        canvas.className='desk-room-canvas'
        gameArea.append(canvas)
        const next:{canvas:HTMLCanvasElement;draw?:Awaited<ReturnType<typeof garageRoomRenderer>>}={canvas}
        this.spatialViews.set(track,next)
        view=next
        const tints=carColours.map(colour=>parseInt(colour.slice(1),16))
        const load = renderers[track]().then(create => create(canvas, tints))
        void load.then(draw=>{
          next.draw=draw
          if(this.spatialTrack===track)this.draw=draw
        }).catch(error=>{
          console.error(error)
          canvas.dataset.failed=startupError(canvas, courses[track].name)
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
    for (const key of keys) controls[keyActions.get(key)!] = true
    if (resetRequested) finger.clear()
    if (follow.checked) finger.apply(controls)
    else driveButtons.apply(controls, !gridLocked)
    if (!gridLocked && (controls.gas || controls.brake)) gameShell.classList.add('keyboard-help-faded')
    const snapshot = lastRoomUpdate.snapshot
    if (this.solo) {
      if (resetRequested) this.solo.reset()
      resetRequested = false
      const { car, engine, world, paused, laps, time, best, missed, hint, last } = this.solo.frame(controls, settingsPanel.open ? 0 : delta, follow.checked ? finger.observe : undefined)
      if (paused || settingsPanel.open) stopDriving()
      else driveAudio(world, car, engine, controls, delta)
      this.showPlace?.([car], 0)
      driveButtons.meter(car.charge)
      const write = (element: Element, text: string) => { if (element.textContent !== text) element.textContent = text }
      write(this.lap, 'Lap ' + (laps + 1))
      write(this.time, clock(time))
      write(this.best, best === undefined ? '' : 'Best ' + clock(best))
      write(this.status, car.phase === 'crashed' ? 'Recovering to the last safe section…'
        : missed ? 'Lap didn’t count. Missed ' + missed + '.'
        : hint ?? (last !== undefined && time < 2.5 ? 'Lap complete · ' + clock(last) : ''))
      return
    }
    const racePhase = lastRoomUpdate.snapshot?.race.phase
    const identify = racePhase === 'countdown' || (racePhase === 'racing' && performance.now() < identifyUntil)
    this.showTrack(snapshot ? snapshot.race.setup.track ?? defaultCourse : undefined)
    if (!snapshot) stopDriving()
    if (room && snapshot) {
      const failed = this.canvas?.dataset.failed
      const slot = lastRoomUpdate.slot
      const charge = snapshot.players.find(p => p.slot === slot)?.car.charge
      driveButtons.meter(charge)
      if (failed) {
        gameArea.classList.remove('loading-desk')
        if (rtt !== undefined) this.status.textContent = failed
        else roomStatus.textContent = failed
      }
      if (this.draw && !failed) room.sendControls(controls, resetRequested)
      resetRequested = false
      const frame = room.frame(delta)
      const camera = frame ? frame.camera : snapshot.race.camera
      const shared = camera?.z !== undefined ? camera.boundary ?? deskSharedView : false
      if (shared === false ? this.shared !== false :
          !this.shared || shared.width !== this.shared.width || shared.height !== this.shared.height) {
        this.shared = shared
        this.fitCanvas()
      }
      if (frame && slot !== undefined && this.draw) {
        if (racePhase === 'racing' || rtt !== undefined) roomAudio(this.draw.world, frame, slot, controls, delta)
        else stopDriving()
        this.showPlace?.(frame.cars, slot, snapshot.race.mode === 'elimination')
        const marker = this.draw(frame, slot, delta, identify, follow.checked ? finger.observe : undefined)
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

enableAudio(mix)
const settingsPanel = settings(clearControls, garageCars, () => garageCars.indexOf(savedCar()), setMix)
if (!roomCode) {
  createRoom.before(document.querySelector('#settings-open')!)
  raceTools.hidden = true
}
const raceView = new RaceView()
let previous = performance.now()
function animate(now: number) {
  raceView.update(now, Math.min(100, Math.max(0, now - previous)))
  previous = now
  requestAnimationFrame(animate)
}
requestAnimationFrame(animate)
