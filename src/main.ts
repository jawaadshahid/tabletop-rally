import Phaser from 'phaser'
import { createCar, fixedStep, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { drawCar, drawWorkshop, world } from './workshop.ts'
import { closeRearBumpGap, trailingCarPosition } from './car-bounds.ts'
import { OnlineRoom } from './online-room.ts'
import { roomCodePattern } from './room-protocol.ts'
import './style.css'

const speedDisplay = document.querySelector<HTMLElement>('#speed')!
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
const pageUrl = new URL(location.href)
const roomCode = pageUrl.searchParams.get('room')
const roomControls = document.querySelector<HTMLElement>('#room-controls')!
const roomStatus = document.querySelector<HTMLElement>('#room-status')!
const createRoom = document.querySelector<HTMLButtonElement>('#create-room')!
const inviteLink = document.querySelector<HTMLInputElement>('#invite-link')!
const startRace = document.querySelector<HTMLButtonElement>('#start-race')!
const leaveRoom = document.querySelector<HTMLAnchorElement>('#leave-room')!
let room: OnlineRoom | undefined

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
    inviteLink.hidden = false
    inviteLink.value = pageUrl.href
    inviteLink.addEventListener('focus', () => inviteLink.select())
    leaveRoom.hidden = false
    pageUrl.searchParams.delete('room')
    leaveRoom.href = pageUrl.href
    room = new OnlineRoom(roomCode, (message, canStart = false, canReset = false, rematch = false) => {
      if (roomStatus.textContent !== message) roomStatus.textContent = message
      startRace.hidden = !canStart
      const label = rematch ? 'Race again' : 'Start race'
      if (startRace.textContent !== label) startRace.textContent = label
      resetButton.disabled = !canReset
    })
    startRace.addEventListener('click', () => room?.startRace())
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
  if (keyActions.has(event.code)) {
    event.preventDefault()
    keys.add(event.code)
  }
  if (event.code === 'KeyR' && !event.repeat) resetRequested = true
})
window.addEventListener('keyup', (event) => keys.delete(event.code))
resetButton.addEventListener('click', () => { resetRequested = true })

const driveButtons = document.querySelectorAll<HTMLButtonElement>('[data-drive]')
for (const button of driveButtons) {
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return
    event.preventDefault()
    button.setPointerCapture(event.pointerId)
    heldPointers.set(event.pointerId, button)
    button.dataset.held = ''
  })
  const release = (event: PointerEvent) => {
    heldPointers.delete(event.pointerId)
    if (![...heldPointers.values()].includes(button)) delete button.dataset.held
  }
  button.addEventListener('pointerup', release)
  button.addEventListener('pointercancel', release)
  button.addEventListener('lostpointercapture', release)
  button.addEventListener('contextmenu', (event) => event.preventDefault())
}

function clearControls() {
  keys.clear()
  heldPointers.clear()
  for (const button of driveButtons) delete button.dataset.held
}
window.addEventListener('blur', clearControls)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearControls()
})

class Workshop extends Phaser.Scene {
  private car = createCar()
  private sprite!: Phaser.GameObjects.Graphics
  private accumulated = 0
  private remoteSprite!: Phaser.GameObjects.Graphics

  create() {
    drawWorkshop(this)
    this.remoteSprite = drawCar(this, 0x65c7ff, 0x3b79bd).setVisible(false)
    this.sprite = drawCar(this)
    this.sprite.setPosition(this.car.x, this.car.y)
    this.cameras.main.setBounds(0, 0, world.width, world.height)
    this.cameras.main.centerOn(this.car.x, this.car.y)
    this.cameras.main.startFollow(this.sprite, false, 0.16, 0.16)

    const fitCamera = (size: Phaser.Structs.Size) => {
      this.cameras.main.setZoom(Math.max(size.width / world.width, size.height / world.height,
        Phaser.Math.Clamp(size.width / 640, 0.83, 1.32)))
    }
    fitCamera(this.scale.gameSize)
    this.scale.on(Phaser.Scale.Events.RESIZE, fitCamera)
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.scale.off(Phaser.Scale.Events.RESIZE, fitCamera)
    })
  }

  update(_time: number, delta: number) {
    if (resetRequested && !room) {
      this.car = createCar()
      this.accumulated = 0
      this.sprite.setPosition(this.car.x, this.car.y).setRotation(this.car.heading)
      this.cameras.main.centerOn(this.car.x, this.car.y)
      speedDisplay.textContent = '0'
      resetRequested = false
      return
    }

    const controls: Controls = { left: false, right: false, gas: false, brake: false }
    for (const key of keys) controls[keyActions.get(key)!] = true
    for (const button of heldPointers.values()) controls[button.dataset.drive as keyof Controls] = true
    if (resetRequested) {
      room?.tick(controls, true)
      resetRequested = false
      this.accumulated = 0
    }
    this.accumulated += Math.min(delta / 1000, 0.1)
    while (this.accumulated >= fixedStep) {
      if (room) room.tick(controls)
      else stepCar(this.car, controls)
      this.accumulated -= fixedStep
    }
    room?.flush()
    const car = room?.car ?? this.car
    this.updateRemote(delta)
    const remote = this.remoteSprite
    if (room?.showRearBump() && remote.visible) {
      const position = closeRearBumpGap({ x: remote.x, y: remote.y, heading: remote.rotation }, car)
      remote.setPosition(position.x, position.y)
    }
    let position = car
    if (room?.canShowContact && remote.visible) {
      const remotePose = { x: remote.x, y: remote.y, heading: remote.rotation }
      const contactPosition = trailingCarPosition(car, remotePose)
      const eased = room.easeRearBump(contactPosition, this.sprite, car.heading, delta)
      position = { ...car, ...trailingCarPosition({ ...car, ...eased }, remotePose) }
    }
    this.sprite.setPosition(position.x, position.y).setRotation(car.heading)
    const speed = String(Math.round(Math.hypot(car.vx, car.vy) * 0.22))
    if (speedDisplay.textContent !== speed) speedDisplay.textContent = speed
  }

  private updateRemote(delta: number) {
    const remote = room?.displayRemote()
    const sprite = this.remoteSprite
    if (!remote) {
      sprite.setVisible(false)
      return
    }
    const distance = Phaser.Math.Distance.Between(sprite.x, sprite.y, remote.x, remote.y)
    const blend = !sprite.visible || distance > 140 ? 1 : 1 - Math.exp(-delta / 24)
    const turn = Phaser.Math.Angle.Wrap(remote.heading - sprite.rotation)
    sprite.setVisible(true)
      .setPosition(Phaser.Math.Linear(sprite.x, remote.x, blend), Phaser.Math.Linear(sprite.y, remote.y, blend))
      .setRotation(sprite.rotation + turn * blend)
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#a97651',
  scale: { mode: Phaser.Scale.RESIZE },
  scene: Workshop,
})
