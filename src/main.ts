import Phaser from 'phaser'
import { createCar, fixedStep, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { drawWorkshop, world } from './workshop.ts'
import { OnlineRoom } from './online-room.ts'
import type { RoomUpdate } from './online-room.ts'
import { driverNameLimit, parseDriverName, raceLaps, startingLives, roomCodePattern, sharedView } from './room-protocol.ts'
import { groundPoint, groundScale, yaw } from './isometric.ts'
import { ModelCar } from './model-car.ts'
import './style.css'

const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
const pageUrl = new URL(location.href)
const roomCode = pageUrl.searchParams.get('room')
const roomControls = document.querySelector<HTMLElement>('#room-controls')!
const roomStatus = document.querySelector<HTMLElement>('#room-status')!
const drivers = document.querySelector<HTMLUListElement>('#drivers')!
const roomMenu = document.querySelector<HTMLDialogElement>('#room-menu')!
const menuButton = document.querySelector<HTMLButtonElement>('#room-menu-button')!
const driverPrompt = document.querySelector<HTMLDialogElement>('#driver-prompt')!
const createRoom = document.querySelector<HTMLButtonElement>('#create-room')!
const inviteLink = document.querySelector<HTMLInputElement>('#invite-link')!
const shareButton = document.querySelector<HTMLButtonElement>('#share-room')!
const shareOptions = document.querySelector<HTMLElement>('#share-options')!
const fullscreen = document.querySelector<HTMLButtonElement>('#fullscreen')!
const gameShell = document.querySelector<HTMLElement>('main')!
const startRace = document.querySelector<HTMLButtonElement>('#start-race')!
const raceMode = document.querySelector<HTMLSelectElement>('#race-mode')!
const leaveRoom = document.querySelector<HTMLAnchorElement>('#leave-room')!
const hud = document.querySelector<HTMLElement>('#room-hud')!
const lobbyInvite = document.querySelector<HTMLElement>('#lobby-invite')!
const setupNote = document.querySelector<HTMLElement>('#setup-note')!
let modeChanged = false
let room: OnlineRoom | undefined
let gridLocked = !!roomCode
let lastRoster = ''
let lastRoomUpdate: RoomUpdate = {}
let orientationWithdrawal: number | undefined
const portraitTouch = matchMedia('(orientation: portrait) and (pointer: coarse)')
const raceSetupPanel = document.querySelector<HTMLElement>('#race-setup')!
const readyButton = document.querySelector<HTMLButtonElement>('#confirm-ready')!
const recoveryCount = document.querySelector<HTMLElement>('#recovery-count')!
const eliminationFrame = document.querySelector<HTMLElement>('#elimination-frame')!
const rotateReady = document.createElement('span')
rotateReady.className = 'driver-detail driver-ready-status'
rotateReady.textContent = 'Rotate to landscape'
rotateReady.setAttribute('role', 'status')
const remoteReadiness = document.createElement('span')
remoteReadiness.className = 'driver-detail driver-ready-status'
const surround = '#171c1d'

function needsLandscape(mode?: string) {
  return mode === 'elimination' && portraitTouch.matches
}

const panelTitle = document.querySelector<HTMLElement>('#panel-title')!
const modeRule = document.querySelector<HTMLElement>('#mode-rule')!
const backLobby = document.querySelector<HTMLButtonElement>('#back-lobby')!

function renderRaceSetup({ snapshot, slot }: RoomUpdate) {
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

  if (raceMode.value !== setup.mode) raceMode.value = setup.mode
  const finished = snapshot.race.phase === 'finished'
  readyButton.hidden = rotate || slot === 0 || finished || snapshot.players.length < 2
  readyButton.disabled = rotate
  rotateReady.hidden = !rotate || finished
  if (readyButton.getAttribute('aria-pressed') !== String(localReady)) {
    readyButton.setAttribute('aria-pressed', String(localReady))
  }
  const readyLabel = localReady ? 'Cancel ready' : 'Ready up'
  if (readyButton.textContent !== readyLabel) readyButton.textContent = readyLabel
  raceMode.hidden = slot !== 0 || finished
  const rule = setup.mode === 'elimination' ? '3 lives · Stay on screen' : '3 laps · First to finish wins'
  modeRule.textContent = finished ? '' : slot === 0 ? rule : (setup.mode === 'elimination' ? 'Elimination · ' : 'Lap race · ') + rule
  startRace.hidden = finished ? rotate || localReady : slot !== 0 || rotate || !setup.ready.includes(1)
  startRace.disabled = startRace.hidden
  startRace.textContent = finished ? (setup.ready.length ? 'Accept rematch' : 'Rematch') : 'Start race'
  const opponent = snapshot.players.find(player => player.slot !== slot)
  const opponentReady = opponent !== undefined && setup.ready.includes(opponent.slot)
  const opponentLabel = opponentReady ? '✓ Ready' : 'Not ready'
  if (remoteReadiness.textContent !== opponentLabel) remoteReadiness.textContent = opponentLabel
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
  const previous = lastRoomUpdate.snapshot?.race
  const current = update.snapshot?.race
  if (!previous || !current || current.phase !== previous.phase) modeChanged = false
  else if (current.setup.mode !== previous.setup.mode) modeChanged = true
  lastRoomUpdate = update
  const { message, snapshot, slot, canReset } = update
  const setup = renderRaceSetup(update)
  const countdown = snapshot?.race.phase === 'countdown'
  const locked = snapshot?.race.phase !== 'racing'
  if (locked !== gridLocked) {
    gridLocked = locked
    clearControls()
  }
  if (countdown && roomMenu.open) roomMenu.close()
  const raceInProgress = snapshot?.race.phase === 'countdown' || snapshot?.race.phase === 'racing'
  const rotate = raceInProgress ? needsLandscape(snapshot?.race.mode)
    : snapshot?.players.length === 2 && needsLandscape(snapshot.race.setup.mode)
  const phase = snapshot?.race.phase
  const finished = phase === 'finished'
  const players = snapshot?.players ?? []
  const localWon = finished && snapshot?.race.order[0] === slot
  let result = ''
  if (finished) {
    result = localWon ? 'You won!' : snapshot?.race.mode === 'elimination' ? 'You were eliminated' : 'You finished 2nd'
  }
  const panel = !snapshot || phase === 'practice' || finished
  gameShell.classList.toggle('room-panel-open', panel)
  panelTitle.hidden = !panel
  panelTitle.textContent = finished ? 'Race results' : 'Race lobby'
  backLobby.hidden = !finished
  leaveRoom.hidden = !panel || finished
  document.querySelector<HTMLElement>('#settings-note')!.hidden = !raceInProgress
  hud.classList.toggle('pit-panel', panel)
  hud.classList.toggle('results', finished)
  const opponent = players.find(player => player.slot !== slot)
  let note = ''
  if (setup && slot !== undefined) {
    const other = opponent?.name ?? 'the other driver'
    if (rotate && (slot === 0 || finished)) note = 'Rotate to landscape for Elimination'
    else if (finished && setup.ready.includes(slot)) note = 'Rematch requested · Waiting for ' + other
    else if (finished && setup.ready.length) note = other + ' wants a rematch'
    else if (!finished && opponent && setup.returnedBy === opponent.slot && !setup.ready.length) note = other + ' returned to the lobby'
    else if (!finished && slot === 0 && opponent && !setup.ready.includes(1)) note = 'Waiting for ' + other + ' to ready up'
    else if (!finished && slot !== 0 && setup.ready.includes(slot)) note = 'Waiting for ' + other + ' to start'
    else if (!finished && modeChanged && slot !== 0) note = 'Mode changed · Ready up again'
  }
  if (setupNote.textContent !== note) setupNote.textContent = note
  setupNote.hidden = !note
  const status = rotate && raceInProgress ? 'Rotate to landscape for Elimination' : result || (phase === 'practice' && players.length === 1 && slot === 1 ? 'Waiting for the host to rejoin' : message) || ''
  if (roomStatus.textContent !== status) roomStatus.textContent = status
  const race = snapshot?.race
  const remaining = race?.phase === 'racing' ? race.camera?.secondsLeft : undefined
  const digit = remaining === undefined ? '' : String(Math.ceil(remaining))
  if (recoveryCount.textContent !== digit) recoveryCount.textContent = digit
  recoveryCount.hidden = !digit
  const ranked = finished || (phase === 'racing' && race?.mode === 'laps')
  const sorted = [...players]
  if (finished && race) sorted.sort((a, b) => race.order.indexOf(a.slot) - race.order.indexOf(b.slot))
  else if (!ranked) sorted.sort((a, b) => a.slot - b.slot)
  const roster = sorted.map((player, index) => ({
    rank: ranked ? index + 1 : undefined,
    name: player.name ?? `Driver ${player.slot + 1}`,
    lives: race?.lives?.[player.slot],
    remote: player.slot !== slot,
    host: player.slot === 0,
    lap: race?.mode === 'laps' && (race.phase === 'racing' || race.phase === 'finished')
      ? Math.min(player.laps + 1, raceLaps) : undefined,
    winner: race?.phase === 'finished' && race.order[0] === player.slot,
  }))
  const rosterKey = JSON.stringify([!!setup, finished, roster])
  if (rosterKey !== lastRoster) {
    const readyFocused = document.activeElement === readyButton
    lastRoster = rosterKey
    drivers.hidden = roster.length === 0
    drivers.replaceChildren(...roster.map(({ name, remote, host, lap, lives, winner, rank }) => {
      const row = document.createElement('li')
      row.innerHTML = carIcon
      row.firstElementChild?.classList.toggle('remote', host)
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
      if (setup && !finished) {
        if (host) {
          const badge = document.createElement('span')
          badge.className = 'you'
          badge.textContent = 'Host'
          row.append(badge)
        } else if (remote) row.append(remoteReadiness)
        else row.append(readyButton, rotateReady)
      }
      if (lives !== undefined) {
        const detail = document.createElement('span')
        detail.className = 'driver-detail lives'
        detail.setAttribute('role', 'img')
        detail.setAttribute('aria-label', `${lives} lives remaining`)
        detail.textContent = '●'.repeat(lives) + '○'.repeat(startingLives - lives)
        row.append(detail)
      }
      if (lap !== undefined) {
        const detail = document.createElement('span')
        detail.className = 'driver-detail'
        detail.textContent = `Lap ${lap}/${raceLaps}`
        row.append(detail)
      }
      if (winner) {
        const trophy = document.createElement('span')
        trophy.className = 'driver-detail'
        trophy.setAttribute('role', 'img')
        trophy.setAttribute('aria-label', 'Winner')
        trophy.textContent = '🏆'
        row.append(trophy)
      }
      return row
    }))
    if (readyFocused && setup && !readyButton.disabled) readyButton.focus()
  }

  const inviting = phase === 'practice' && players.length === 1 && slot === 0
  const inviteParent = inviting ? lobbyInvite : roomControls
  if (shareButton.parentElement !== inviteParent) inviteParent.prepend(shareButton)
  shareButton.hidden = !inviting
  if (shareButton.hidden) {
    shareOptions.hidden = true
    shareButton.setAttribute('aria-expanded', 'false')
  }
  resetButton.hidden = !canReset || panel
}

fullscreen.hidden = !document.fullscreenEnabled || !gameShell.requestFullscreen
fullscreen.addEventListener('click', async () => {
  try {
    if (roomMenu.open) roomMenu.close()
    if (document.fullscreenElement) await document.exitFullscreen()
    else await gameShell.requestFullscreen()
  } catch {
    fullscreen.hidden = true
  }
})
document.addEventListener('fullscreenchange', () => {
  const active = !!document.fullscreenElement
  const label = active ? 'Exit full screen' : 'Full screen'
  fullscreen.dataset.active = String(active)
  fullscreen.setAttribute('aria-label', label)
  fullscreen.title = label
})

function configureSharing(url: string) {
  shareButton.hidden = false
  const feedback = document.querySelector<HTMLElement>('#share-feedback')!
  const data = { title: 'Tabletop Rally', text: 'Join my Tabletop Rally room', url }
  roomMenu.addEventListener('close', () => {
    shareOptions.hidden = true
    shareButton.setAttribute('aria-expanded', 'false')
  })
  inviteLink.value = url
  inviteLink.addEventListener('focus', () => inviteLink.select())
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
      inviteLink.hidden = false
      inviteLink.select()
      feedback.textContent = 'Select and copy the link'
    }
  })
}

document.querySelector('#room-tools')!.append(fullscreen, resetButton)
menuButton.hidden = false
menuButton.addEventListener('click', () => {
  clearControls()
  roomMenu.showModal()
})
document.querySelector<HTMLButtonElement>('#edit-name')!.hidden = !(roomCode && roomCodePattern.test(roomCode))

const keyActions = new Map<string, keyof Controls>([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
const keys = new Set<string>()
const heldTouches = new Map<number, HTMLButtonElement>()
const heldPointers = new Map<number, HTMLButtonElement>()
let resetRequested = false

if (location.protocol === 'http:' || location.protocol === 'https:') {
  roomControls.hidden = false
  createRoom.addEventListener('click', () => {
    const random = crypto.getRandomValues(new Uint8Array(8))
    const code = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('')
    pageUrl.hash = 'create'
    pageUrl.searchParams.set('room', code)
    location.assign(pageUrl)
  })
  if (roomCode !== null && roomCodePattern.test(roomCode)) {
    createRoom.hidden = true
    const creating = pageUrl.hash === '#create'
    pageUrl.hash = ''
    history.replaceState(null, '', pageUrl)
    if (creating) {
      document.querySelector<HTMLElement>('#driver-prompt-title')!.textContent = 'Create a room'
      document.querySelector<HTMLButtonElement>('#submit-driver-name')!.textContent = 'Create room'
    }
    configureSharing(pageUrl.href)
    leaveRoom.hidden = false
    pageUrl.searchParams.delete('room')
    leaveRoom.href = pageUrl.href
    gameShell.classList.add('room-active')
    document.querySelector<HTMLElement>('#game-title')!.hidden = true
    hud.append(leaveRoom)
    lobbyInvite.append(shareOptions)
    backLobby.addEventListener('click', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      if (setup) room?.updateRaceSetup(setup.revision, { action: 'lobby' })
    })

    raceMode.addEventListener('change', () => {
      const setup = lastRoomUpdate.snapshot?.race.setup
      if (!setup) return
      const mode = raceMode.value === 'elimination' ? 'elimination' : 'laps'
      room?.updateRaceSetup(setup.revision, { action: 'mode', mode })
      raceMode.value = setup.mode
    })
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

    const editName = document.querySelector<HTMLButtonElement>('#edit-name')!
    const cancelEdit = document.querySelector<HTMLButtonElement>('#cancel-edit-name')!
    const cancelJoin = document.querySelector<HTMLAnchorElement>('#cancel-join')!
    const title = document.querySelector<HTMLElement>('#driver-prompt-title')!
    const submitName = document.querySelector<HTMLButtonElement>('#submit-driver-name')!
    const nameKey = `rally-name:${roomCode}`
    let driverName: string | undefined
    try { driverName = parseDriverName(sessionStorage.getItem(nameKey)) } catch { /* Storage can be unavailable. */ }
    const nameInput = document.querySelector<HTMLInputElement>('#driver-name')!
    nameInput.maxLength = driverNameLimit
    document.querySelector<HTMLAnchorElement>('#cancel-join')!.href = leaveRoom.href
    driverPrompt.addEventListener('cancel', event => { if (!room) event.preventDefault() })
    cancelEdit.addEventListener('click', () => driverPrompt.close())
    editName.addEventListener('click', () => {
      roomMenu.close()
      title.textContent = 'Edit display name'
      submitName.textContent = 'Save name'
      cancelJoin.hidden = true
      cancelEdit.hidden = false
      nameInput.value = driverName ?? ''
      nameInput.setCustomValidity('')
      driverPrompt.showModal()
    })
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''))
    document.querySelector('#driver-form')!.addEventListener('submit', event => {
      event.preventDefault()
      const name = parseDriverName(nameInput.value)
      if (!name) {
        nameInput.setCustomValidity('Enter a display name.')
        nameInput.reportValidity()
        return
      }
      driverName = name
      try { sessionStorage.setItem(nameKey, name) } catch { /* Keep the name in memory. */ }
      driverPrompt.close()
      if (room) room.setName(name)
      else room = new OnlineRoom(roomCode, name, renderRoom)
    })
    if (driverName) room = new OnlineRoom(roomCode, driverName, renderRoom)
    else driverPrompt.showModal()
  } else if (roomCode !== null) {
    roomStatus.textContent = 'Invalid room link'
  }
}

window.addEventListener('keydown', (event) => {
  if (driverPrompt.open || roomMenu.open || event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLSelectElement) return
  if (keyActions.has(event.code)) {
    event.preventDefault()
    if (!gridLocked && !event.repeat) keys.add(event.code)
  }
  if (event.code === 'KeyR' && !event.repeat && !gridLocked) resetRequested = true
})
window.addEventListener('keyup', (event) => keys.delete(event.code))
resetButton.addEventListener('click', () => {
  if (roomMenu.open) roomMenu.close()
  resetRequested = true
})

for (const eventName of ['selectstart', 'contextmenu', 'dragstart']) {
  document.addEventListener(eventName, event => {
    if (!(event.target instanceof HTMLInputElement)) event.preventDefault()
  })
}

const driveButtons = document.querySelectorAll<HTMLButtonElement>('[data-drive]')
for (const button of driveButtons) {
  button.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'touch' || event.button !== 0) return
    event.preventDefault()
    if (gridLocked) return
    try {
      button.setPointerCapture(event.pointerId)
    } catch {
      // Window-level release handling is also installed.
    }
    heldPointers.set(event.pointerId, button)
    button.dataset.held = ''
  })
  button.addEventListener('lostpointercapture', releasePointer)
  button.addEventListener('touchstart', event => {
    if (event.cancelable) event.preventDefault()
    reconcileTouches(event)
    if (gridLocked) return
    for (const touch of event.changedTouches) heldTouches.set(touch.identifier, button)
    updateHeldButtons()
  }, { passive: false })
}

function releasePointer(event: PointerEvent) {
  if (heldPointers.delete(event.pointerId)) updateHeldButtons()
}

function updateHeldButtons() {
  const held = new Set([...heldPointers.values(), ...heldTouches.values()])
  for (const button of driveButtons) {
    if (held.has(button)) button.dataset.held = ''
    else delete button.dataset.held
  }
}

function reconcileTouches(event: TouchEvent) {
  const active = new Set(Array.from(event.touches, touch => touch.identifier))
  for (const id of heldTouches.keys()) {
    if (!active.has(id)) heldTouches.delete(id)
  }
  updateHeldButtons()
}

for (const eventName of ['touchstart', 'touchend', 'touchcancel'] as const) {
  window.addEventListener(eventName, reconcileTouches, { capture: true, passive: true })
}
window.addEventListener('pointerup', releasePointer, true)
window.addEventListener('pointercancel', releasePointer, true)

function clearControls() {
  resetRequested = false
  for (const [pointer, button] of heldPointers) {
    if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer)
  }
  keys.clear()
  room?.releaseControls()
  heldPointers.clear()
  heldTouches.clear()
  for (const button of driveButtons) delete button.dataset.held
}
window.addEventListener('blur', clearControls)
window.addEventListener('pagehide', clearControls)
document.addEventListener('fullscreenchange', clearControls)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearControls()
})

class Workshop extends Phaser.Scene {
  private car = createCar()
  private accumulated = 0
  private sharedCameraActive = false
  private gridLights!: Phaser.GameObjects.Graphics
  private lastLight = 0
  private followedSlot?: number
  private localModel!: ModelCar
  private remoteModel!: ModelCar

  create() {
    drawWorkshop(this).setRotation(yaw)
    this.localModel = new ModelCar(this, false)
    this.remoteModel = new ModelCar(this, true)
    this.localModel.draw(this.car)
    this.remoteModel.draw()
    const lights = groundPoint(this.car.x + 18, this.car.y - 61)
    this.gridLights = this.add.graphics().setPosition(lights.x, lights.y).setRotation(yaw).setDepth(10)
    this.followLocalCar()

    const gameArea = document.querySelector<HTMLElement>('#game')!
    const resize = () => {
      const { clientWidth: width, clientHeight: height } = gameArea
      if (!width || !height) return
      if (this.scale.width !== width || this.scale.height !== height) this.scale.resize(width, height)
      this.fitCamera(this.scale.gameSize)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(gameArea)
    resize()
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => observer.disconnect())
  }

  private fitCamera(size: Phaser.Structs.Size) {
    const camera = this.cameras.main
    const followZoom = Math.max(size.width / world.width, size.height / (world.height * groundScale),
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
    const target = lastRoomUpdate.slot === 0 ? this.remoteModel.surface : this.localModel.surface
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

  update(_time: number, delta: number) {
    if (resetRequested && !room) {
      this.car = createCar()
      this.accumulated = 0
      this.localModel.draw(this.car)
      resetRequested = false
      this.followLocalCar()
      return
    }

    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[keyActions.get(key)!] = true
    for (const button of heldPointers.values()) controls[button.dataset.drive as keyof Controls] = true
    for (const button of heldTouches.values()) controls[button.dataset.drive as keyof Controls] = true
    if (room) {
      room.sendControls(controls, resetRequested)
      resetRequested = false
      const frame = room.frame(delta)
      const localIsBlue = lastRoomUpdate.slot === 0
      this.localModel.draw(localIsBlue ? frame?.remote : frame?.car)
      this.remoteModel.draw(localIsBlue ? frame?.car : frame?.remote)
      if (lastRoomUpdate.slot !== this.followedSlot) {
        this.followedSlot = lastRoomUpdate.slot
        if (!this.sharedCameraActive) this.followLocalCar()
      }
      this.updateCamera(frame?.camera)
    } else {
      this.accumulated += Math.min(delta / 1000, 0.1)
      while (this.accumulated >= fixedStep) {
        stepCar(this.car, controls)
        this.accumulated -= fixedStep
      }
      this.localModel.draw(this.car)
    }
    this.updateLights()
  }

  private updateLights() {
    const state = lastRoomUpdate.snapshot?.race.roundWinner === undefined ? room?.startLight ?? 0 : 0
    if (state === this.lastLight) return
    this.lastLight = state
    const lights = this.gridLights.clear()
    if (!state) return
    lights.fillStyle(0x15191b).fillRoundedRect(-38, -13, 76, 26, 7)
    for (let i = 0; i < 4; i++) {
      const on = state === 4 ? i === 3 : i < 4 - state
      lights.fillStyle(on ? (i === 3 ? 0x6cff94 : 0xff5057) : 0x555b5d)
        .fillCircle(-27 + i * 18, 0, 6)
    }
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: surround,
  scale: { mode: Phaser.Scale.NONE },
  scene: Workshop,
})
