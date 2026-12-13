import Phaser from 'phaser'
import { groundPoint, groundScale, yaw } from './isometric.ts'
import type { CarState } from './driving.ts'
import amberCoupe from './assets/coupe-amber.png'
import blueCoupe from './assets/coupe-blue.png'

const headings = 96
export const carColours = ['#65c7ff', '#ffa948', '#a9ce64', '#ac9bee']
const extraTints = [0x84ff8d, 0xff80ff]

export function loadCars(scene: Phaser.Scene) {
  const frames = { frameWidth: 96, frameHeight: 96 }
  scene.load.spritesheet('coupe-amber', amberCoupe, frames)
  scene.load.spritesheet('coupe-blue', blueCoupe, frames)
}

export class ModelCar {
  readonly surface: Phaser.GameObjects.Image
  private readonly number: Phaser.GameObjects.Text

  constructor(scene: Phaser.Scene, private readonly slot: number) {
    this.surface = scene.add.image(0, 0, slot === 0 || slot === 3 ? 'coupe-blue' : 'coupe-amber', 0)
      .setOrigin(0.5).setScale(0.5, 0.5 / groundScale)
    if (slot >= 2) this.surface.setTint(extraTints[slot - 2])
    this.number = scene.add.text(0, 0, String(slot + 1), {
      fontFamily: 'system-ui', fontSize: '13px', fontStyle: 'bold',
      color: carColours[slot], stroke: '#172020', strokeThickness: 3,
    }).setOrigin(.5).setScale(1, 1 / groundScale).setDepth(2).setVisible(false)
  }

  draw(pose?: Pick<CarState, 'x' | 'y' | 'heading'>, showNumber = false, local = false) {
    this.surface.setVisible(!!pose)
    this.number.setVisible(!!pose && (showNumber || local))
    if (!pose) return
    const centre = groundPoint(pose.x, pose.y)
    const nearest = Math.round((pose.heading + yaw) * headings / (2 * Math.PI))
    const frame = ((nearest % headings) + headings) % headings
    this.surface.setFrame(frame).setPosition(centre.x, centre.y).setDepth(1 + centre.y / 10000)
    this.number.setPosition(centre.x, centre.y - 31)
    const label = local ? 'YOU' : String(this.slot + 1)
    if (this.number.text !== label) this.number.setText(label).setColor(local ? '#fff' : carColours[this.slot])
  }
}
