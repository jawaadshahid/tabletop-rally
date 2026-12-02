import Phaser from 'phaser'
import { createCar, fixedStep, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { drawCar, drawWorkshop, world } from './workshop.ts'
import { OnlineRoom } from './online-room.ts'
import type { RoomUpdate } from './online-room.ts'
import { driverNameLimit, parseDriverName, raceLaps, roomCodePattern, sharedView } from './room-protocol.ts'
import { drivingTilt, isometricTilt, groundPoint, ModelCar } from './model-car.ts'
import './style.css'

const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
const pageUrl = new URL(location.href)
const roomCode = pageUrl.searchParams.get('room')
const viewButton = document.querySelector<HTMLSelectElement>('#view-3d')!
const isoOption = viewButton.querySelector<HTMLOptionElement>('option[value="iso"]')!
let preferred = pageUrl.searchParams.get('view')
if (!preferred) {
  try { preferred = sessionStorage.getItem('rally-view') } catch { /* Storage is optional. */ }
}
let preferredView = preferred === '2d' || preferred === '3d' ? preferred : 'iso'
viewButton.value = preferredView
viewButton.addEventListener('change', () => {
  preferredView = viewButton.value
  try { sessionStorage.setItem('rally-view', preferredView) } catch { /* Keep the in-memory choice. */ }
  viewButton.blur()
  if (roomMenu.open) roomMenu.close()
})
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

function renderRaceSetup({ snapshot, slot, rematch }: RoomUpdate) {
  if (!snapshot || snapshot.players.length !== 2 ||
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
  readyButton.hidden = rotate
  readyButton.disabled = rotate
  rotateReady.hidden = !rotate
  if (readyButton.getAttribute('aria-pressed') !== String(localReady)) {
    readyButton.setAttribute('aria-pressed', String(localReady))
  }
  const readyLabel = localReady ? 'Cancel ready' : 'Confirm ready'
  if (readyButton.textContent !== readyLabel) readyButton.textContent = readyLabel
  startRace.disabled = rotate || setup.ready.length !== 2
  const label = rematch && setup.mode === snapshot.race.mode ? 'Rematch' : 'Start race'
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
  const status = rotate && raceInProgress ? 'Rotate to landscape for Elimination' : message ?? ''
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
      if (setup) {
        if (remote) row.append(remoteReadiness)
        else row.append(readyButton, rotateReady)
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
    document.querySelector('#room-tools')!.append(viewButton, fullscreen, resetButton)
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

const keyActions = new Map<string, keyof Controls>([
  ['ArrowLeft', 'left'], ['KeyA', 'left'], ['ArrowRight', 'right'], ['KeyD', 'right'],
  ['ArrowUp', 'gas'], ['KeyW', 'gas'], ['ArrowDown', 'brake'], ['KeyS', 'brake'],
])
const keys = new Set<string>()
const heldTouches = new Map<number, HTMLButtonElement>()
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
  private sprite!: Phaser.GameObjects.Graphics
  private accumulated = 0
  private sharedCameraActive = false
  private gridLights!: Phaser.GameObjects.Graphics
  private lastLight = 0
  private remoteSprite!: Phaser.GameObjects.Graphics

  private view = ''
  private board!: Phaser.GameObjects.Image
  private followPoint!: Phaser.GameObjects.Zone
  private lightAnchor = createCar()
  private groundYaw = NaN
  private localModel!: ModelCar
  private remoteModel!: ModelCar
  private resultCamera?: Phaser.Cameras.Scene2D.Camera
  private victoryStart = 0
  private previousPhase?: string
  private reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

  create() {
    this.localModel = new ModelCar(this, false)
    this.remoteModel = new ModelCar(this, true)
    this.board = drawWorkshop(this)
    this.followPoint = this.add.zone(this.car.x, this.car.y, 1, 1)
    this.remoteSprite = drawCar(this, 0x65c7ff, 0x3b79bd).setVisible(false)
    this.sprite = drawCar(this)
    const spawn = this.lightAnchor
    this.gridLights = this.add.graphics().setPosition(spawn.x + 18, spawn.y - 61).setDepth(10)
    this.sprite.setPosition(this.car.x, this.car.y)
    this.cameras.main.setBounds(0, 0, world.width, world.height)
    this.cameras.main.centerOn(this.car.x, this.car.y)
    this.cameras.main.startFollow(this.followPoint, false, 0.16, 0.16)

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
    const groundScale = Math.cos(this.view === 'iso' ? isometricTilt : this.view === '3d' ? drivingTilt : 0)
    const followZoom = Math.max(size.width / world.width, size.height / (world.height * groundScale),
      Phaser.Math.Clamp(size.width / 640, 0.83, 1.32))
    if (this.sharedCameraActive) {
      const zoom = Math.min(size.width / sharedView.width, size.height / (sharedView.height * groundScale), followZoom * 0.85)
      const width = sharedView.width * zoom
      const height = sharedView.height * zoom * groundScale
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

  private updateCamera(view?: { x: number; y: number }) {
    const camera = this.cameras.main
    if (!!view !== this.sharedCameraActive) {
      this.sharedCameraActive = !!view
      if (view) {
        camera.stopFollow().removeBounds()
      } else {
        camera.setBounds(0, 0, world.width, world.height)
        camera.centerOn(this.sprite.x, this.sprite.y)
        camera.startFollow(this.followPoint, false, 0.16, 0.16)
      }
      this.fitCamera(this.scale.gameSize)
    }
    if (view) camera.centerOn(view.x, view.y)
  }

  private drawPresentation(time: number) {
    const { snapshot, slot } = lastRoomUpdate
    const race = snapshot?.race
    const setupPhase = race?.phase === 'practice' || race?.phase === 'finished'
    const elimination = this.sharedCameraActive || (setupPhase ? race.setup.mode : race?.mode) === 'elimination'
    if (isoOption.disabled !== elimination) isoOption.disabled = elimination
    const effectiveView = elimination && preferredView === 'iso' ? '3d' : preferredView
    if (viewButton.value !== effectiveView) viewButton.value = effectiveView
    const changed = this.view !== effectiveView
    this.view = effectiveView
    const useModels = this.view !== '2d'
    const iso = this.view === 'iso'
    const driveYaw = iso ? Math.PI / 4 : 0
    if (changed) this.fitCamera(this.scale.gameSize)
    const phase = race?.phase
    const winner = snapshot?.race.order[0]
    const target = winner === slot ? this.sprite : this.remoteSprite
    const canShowResult = useModels && phase === 'finished' && winner !== undefined &&
      target.visible && !this.reducedMotion.matches
    if (canShowResult && this.previousPhase === 'racing') {
      this.victoryStart = time
      this.resultCamera = this.cameras.add().setBackgroundColor(surround)
    }
    this.previousPhase = phase
    const baseTilt = iso ? isometricTilt : drivingTilt
    let tilt = baseTilt
    let yaw = driveYaw
    if (this.resultCamera) {
      const elapsed = time - this.victoryStart
      if (!canShowResult || elapsed >= 2500) {
        this.cameras.remove(this.resultCamera)
        this.resultCamera = undefined
        this.cameras.main.visible = true
        this.fitCamera(this.scale.gameSize)
      } else {
        this.cameras.main.visible = false
        eliminationFrame.hidden = true
        const { width, height } = this.scale.gameSize
        const ease = Phaser.Math.Easing.Sine.Out(Math.min(elapsed / 650, 1))
        tilt = baseTilt + ease * (isometricTilt - baseTilt)
        yaw = driveYaw + ease * (Math.PI / 4 - driveYaw)
        const zoom = Phaser.Math.Clamp(Math.min(width / 130, height / 88), 1, 5)
        this.resultCamera.setViewport(0, 0, width, height).setZoom(zoom, zoom * Math.cos(tilt))
        const focus = groundPoint(target.x, target.y, yaw)
        this.resultCamera.centerOn(focus.x, focus.y)
      }
    }
    if (yaw !== this.groundYaw) {
      this.groundYaw = yaw
      this.board.setRotation(yaw)
      const lights = groundPoint(this.lightAnchor.x + 18, this.lightAnchor.y - 61, yaw)
      this.gridLights.setPosition(lights.x, lights.y).setRotation(yaw)
    }
    const follow = groundPoint(this.sprite.x, this.sprite.y, driveYaw)
    this.followPoint.setPosition(follow.x, follow.y)
    if (changed) {
      if (iso) this.cameras.main.removeBounds()
      else if (!this.sharedCameraActive) this.cameras.main.setBounds(0, 0, world.width, world.height)
      if (!this.sharedCameraActive) this.cameras.main.centerOn(follow.x, follow.y)
    }
    this.localModel.draw(this.sprite, useModels, tilt, yaw)
    this.remoteModel.draw(this.remoteSprite, useModels, tilt, yaw)
  }

  update(time: number, delta: number) {
    if (resetRequested && !room) {
      this.car = createCar()
      this.accumulated = 0
      this.sprite.setPosition(this.car.x, this.car.y).setRotation(this.car.heading)
      resetRequested = false
      this.drawPresentation(time)
      this.cameras.main.centerOn(this.followPoint.x, this.followPoint.y)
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
    this.drawPresentation(time)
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
  scale: { mode: Phaser.Scale.NONE },
  scene: Workshop,
})
