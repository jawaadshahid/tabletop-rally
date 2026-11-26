import Phaser from 'phaser'
import { createCar, fixedStep, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { drawCar, drawWorkshop, world } from './workshop.ts'
import { OnlineRoom } from './online-room.ts'
import type { RoomUpdate } from './online-room.ts'
import { driverNameLimit, parseDriverName, raceLaps, roomCodePattern, sharedView } from './room-protocol.ts'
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
let room: OnlineRoom | undefined
let gridLocked = false
let lastRoster = ''
let lastRoomUpdate: RoomUpdate = {}
let orientationWithdrawal: number | undefined
const portraitTouch = matchMedia('(orientation: portrait) and (pointer: coarse)')
const raceSetupPanel = document.querySelector<HTMLElement>('#race-setup')!
const readyButton = document.querySelector<HTMLButtonElement>('#confirm-ready')!
const eliminationFrame = document.querySelector<HTMLElement>('#elimination-frame')!
const remoteReadiness = document.createElement('span')
remoteReadiness.className = 'driver-detail driver-ready-status'
const surround = '#171c1d'

function needsLandscape(mode?: string) {
  return mode === 'elimination' && portraitTouch.matches
}

function renderRaceSetup({ snapshot, slot, rematch }: RoomUpdate) {
  if (!snapshot || snapshot.players.length !== 2 ||
      (snapshot.race.phase !== 'practice' && snapshot.race.phase !== 'finished')) {
    raceSetupPanel.hidden = true
    readyButton.hidden = true
    startRace.hidden = true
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
  readyButton.hidden = false
  startRace.hidden = false
  readyButton.disabled = rotate
  if (readyButton.getAttribute('aria-pressed') !== String(localReady)) {
    readyButton.setAttribute('aria-pressed', String(localReady))
  }
  const readyLabel = localReady ? 'Cancel ready' : 'Confirm ready'
  if (readyButton.textContent !== readyLabel) readyButton.textContent = readyLabel
  startRace.disabled = rotate || setup.ready.length !== 2
  const label = rematch ? 'Race again' : 'Start race'
  if (startRace.textContent !== label) startRace.textContent = label
  const opponent = snapshot.players.find(player => player.slot !== slot)
  const opponentReady = opponent !== undefined && setup.ready.includes(opponent.slot)
  const opponentLabel = opponentReady ? 'Ready' : 'Not ready'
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
  lastRoomUpdate = update
  const { message, snapshot, slot, canReset, rematch } = update
  const setup = renderRaceSetup(update)
  const countdown = snapshot?.race.phase === 'countdown'
  if (countdown !== gridLocked) {
    gridLocked = countdown
    clearControls()
    if (countdown && roomMenu.open) roomMenu.close()
  }
  const raceInProgress = snapshot?.race.phase === 'countdown' || snapshot?.race.phase === 'racing'
  const rotate = raceInProgress ? needsLandscape(snapshot?.race.mode)
    : snapshot?.players.length === 2 && needsLandscape(snapshot.race.setup.mode)
  const status = rotate ? 'Rotate to landscape for Elimination' : message ?? ''
  if (roomStatus.textContent !== status) roomStatus.textContent = status
  const race = snapshot?.race
  const roster = snapshot?.players.length === 2 ? [...snapshot.players].sort((a, b) => a.slot - b.slot).map(player => ({
    name: player.name ?? `Driver ${player.slot + 1}`,
    remote: player.slot !== slot,
    lap: race?.mode === 'laps' && (race.phase === 'racing' || race.phase === 'finished')
      ? Math.min(player.laps + 1, raceLaps) : undefined,
    winner: race?.phase === 'finished' && race.order[0] === player.slot,
  })) : []
  const rosterKey = JSON.stringify([!!setup, roster])
  if (rosterKey !== lastRoster) {
    const readyFocused = document.activeElement === readyButton
    lastRoster = rosterKey
    drivers.hidden = roster.length === 0
    drivers.replaceChildren(...roster.map(({ name, remote, lap, winner }) => {
      const row = document.createElement('li')
      row.innerHTML = carIcon
      row.firstElementChild?.classList.toggle('remote', remote)
      const label = document.createElement('bdi')
      label.className = 'driver-name'
      label.textContent = name
      row.append(label)
      if (setup) row.append(remote ? remoteReadiness : readyButton)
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

  shareButton.hidden = !(canReset || rematch)
  if (shareButton.hidden) {
    shareOptions.hidden = true
    shareButton.setAttribute('aria-expanded', 'false')
  }
  resetButton.disabled = !canReset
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

if (location.protocol === 'http:' || location.protocol === 'https:') {
  roomControls.hidden = false
  createRoom.addEventListener('click', () => {
    const random = crypto.getRandomValues(new Uint8Array(8))
    const code = Array.from(random, (byte) => byte.toString(16).padStart(2, '0')).join('')
    pageUrl.searchParams.set('room', code)
    location.assign(pageUrl)
  })
  if (roomCode !== null && roomCodePattern.test(roomCode)) {
    createRoom.hidden = true
    configureSharing(pageUrl.href)
    leaveRoom.hidden = false
    pageUrl.searchParams.delete('room')
    leaveRoom.href = pageUrl.href
    gameShell.classList.add('room-active')
    document.querySelector<HTMLElement>('#game-title')!.hidden = true
    document.querySelector('#room-tools')!.append(fullscreen, resetButton)
    roomMenu.insertBefore(roomControls, document.querySelector('#room-tools'))
    menuButton.hidden = false
    menuButton.addEventListener('click', () => {
      clearControls()
      roomMenu.showModal()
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
      room?.updateRaceSetup(setup.revision, { action: 'start' })
    })
    portraitTouch.addEventListener('change', () => renderRoom(lastRoomUpdate))

    const nameInput = document.querySelector<HTMLInputElement>('#driver-name')!
    nameInput.maxLength = driverNameLimit
    document.querySelector<HTMLAnchorElement>('#cancel-join')!.href = leaveRoom.href
    driverPrompt.addEventListener('cancel', event => event.preventDefault())
    nameInput.addEventListener('input', () => nameInput.setCustomValidity(''))
    document.querySelector('#driver-form')!.addEventListener('submit', event => {
      event.preventDefault()
      const name = parseDriverName(nameInput.value)
      if (!name) {
        nameInput.setCustomValidity('Enter a display name.')
        nameInput.reportValidity()
        return
      }
      driverPrompt.close()
      room = new OnlineRoom(roomCode, name, renderRoom)
    })
    driverPrompt.showModal()
  } else if (roomCode !== null) {
    roomStatus.textContent = 'Invalid room link'
  }
}

const keyActions = new Map<string, keyof Controls>([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
const keys = new Set<string>()
const heldPointers = new Map<number, HTMLButtonElement>()
let resetRequested = false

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
    if (event.button !== 0) return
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
}

function releasePointer(event: PointerEvent) {
  const button = heldPointers.get(event.pointerId)
  heldPointers.delete(event.pointerId)
  if (button && ![...heldPointers.values()].includes(button)) delete button.dataset.held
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
  private sprite!: Phaser.GameObjects.Graphics
  private accumulated = 0
  private sharedCameraActive = false
  private gridLights!: Phaser.GameObjects.Graphics
  private lastLight = 0
  private remoteSprite!: Phaser.GameObjects.Graphics

  create() {
    drawWorkshop(this)
    this.remoteSprite = drawCar(this, 0x65c7ff, 0x3b79bd).setVisible(false)
    this.sprite = drawCar(this)
    const spawn = createCar()
    this.gridLights = this.add.graphics().setPosition(spawn.x + 18, spawn.y - 61).setDepth(10)
    this.sprite.setPosition(this.car.x, this.car.y)
    this.cameras.main.setBounds(0, 0, world.width, world.height)
    this.cameras.main.centerOn(this.car.x, this.car.y)
    this.cameras.main.startFollow(this.sprite, false, 0.16, 0.16)

    this.fitCamera(this.scale.gameSize)
    this.scale.on(Phaser.Scale.Events.RESIZE, this.fitCamera, this)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, this.fitCamera, this)
    })
  }

  private fitCamera(size: Phaser.Structs.Size) {
    const camera = this.cameras.main
    const followZoom = Math.max(size.width / world.width, size.height / world.height,
      Phaser.Math.Clamp(size.width / 640, 0.83, 1.32))
    if (this.sharedCameraActive) {
      const zoom = Math.min(size.width / sharedView.width, size.height / sharedView.height, followZoom * 0.85)
      const width = sharedView.width * zoom
      const height = sharedView.height * zoom
      const left = (size.width - width) / 2
      const top = (size.height - height) / 2
      camera.setViewport(left, top, width, height)
      camera.setZoom(zoom)
      camera.setBackgroundColor('#594233')
      Object.assign(eliminationFrame.style, {
        left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`,
      })
      eliminationFrame.hidden = false
    } else {
      camera.setViewport(0, 0, size.width, size.height)
      camera.setZoom(followZoom)
      camera.setBackgroundColor('#a97651')
      eliminationFrame.hidden = true
    }
  }

  private updateCamera(view?: { x: number; y: number }) {
    const camera = this.cameras.main
    if (!!view !== this.sharedCameraActive) {
      this.sharedCameraActive = !!view
      if (view) {
        camera.stopFollow().removeBounds()
      } else {
        camera.setBounds(0, 0, world.width, world.height)
        camera.centerOn(this.sprite.x, this.sprite.y)
        camera.startFollow(this.sprite, false, 0.16, 0.16)
      }
      this.fitCamera(this.scale.gameSize)
    }
    if (view) camera.centerOn(view.x, view.y)
  }

  update(_time: number, delta: number) {
    if (resetRequested && !room) {
      this.car = createCar()
      this.accumulated = 0
      this.sprite.setPosition(this.car.x, this.car.y).setRotation(this.car.heading)
      this.cameras.main.centerOn(this.car.x, this.car.y)
      resetRequested = false
      return
    }

    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[keyActions.get(key)!] = true
    for (const button of heldPointers.values()) controls[button.dataset.drive as keyof Controls] = true
    if (room) {
      room.sendControls(controls, resetRequested)
      resetRequested = false
      const frame = room.frame(delta)
      const remote = frame?.remote
      this.remoteSprite.setVisible(!!remote)
      if (remote) this.remoteSprite.setPosition(remote.x, remote.y).setRotation(remote.heading)
      if (frame?.car) this.sprite.setPosition(frame.car.x, frame.car.y).setRotation(frame.car.heading)
      this.updateCamera(frame?.camera)
    } else {
      this.accumulated += Math.min(delta / 1000, 0.1)
      while (this.accumulated >= fixedStep) {
        stepCar(this.car, controls)
        this.accumulated -= fixedStep
      }
      this.sprite.setPosition(this.car.x, this.car.y).setRotation(this.car.heading)
    }
    this.updateLights()
  }

  private updateLights() {
    const state = room?.startLight ?? 0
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
  scale: { mode: Phaser.Scale.RESIZE },
  scene: Workshop,
})
