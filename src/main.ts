import Phaser from 'phaser'
import { createCar, fixedStep, stepCar } from './driving.ts'
import type { Controls } from './driving.ts'
import { drawCar, drawWorkshop, world } from './workshop.ts'
import './style.css'

const speedDisplay = document.querySelector<HTMLElement>('#speed')!
const resetButton = document.querySelector<HTMLButtonElement>('#reset')!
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

  create() {
    drawWorkshop(this)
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
    if (resetRequested) {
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
    this.accumulated += Math.min(delta / 1000, 0.1)
    while (this.accumulated >= fixedStep) {
      stepCar(this.car, controls)
      this.accumulated -= fixedStep
    }
    this.sprite.setPosition(this.car.x, this.car.y).setRotation(this.car.heading)
    const speed = String(Math.round(Math.hypot(this.car.vx, this.car.vy) * 0.22))
    if (speedDisplay.textContent !== speed) speedDisplay.textContent = speed
  }
}

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  backgroundColor: '#a97651',
  scale: { mode: Phaser.Scale.RESIZE },
  scene: Workshop,
})
