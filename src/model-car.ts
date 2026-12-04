import Phaser from 'phaser'
import { groundPoint, groundScale, yaw } from './isometric.ts'
import type { CarState } from './driving.ts'
import amberCoupe from './assets/coupe-amber.png'
import blueCoupe from './assets/coupe-blue.png'

const headings = 96

export function loadCars(scene: Phaser.Scene) {
  const frames = { frameWidth: 96, frameHeight: 80 }
  scene.load.spritesheet('coupe-amber', amberCoupe, frames)
  scene.load.spritesheet('coupe-blue', blueCoupe, frames)
}

export class ModelCar {
  readonly surface: Phaser.GameObjects.Image

  constructor(scene: Phaser.Scene, blue: boolean) {
    this.surface = scene.add.image(0, 0, blue ? 'coupe-blue' : 'coupe-amber', 0)
      .setOrigin(0.5, 46 / 80).setScale(0.5, 0.5 / groundScale)
  }

  draw(pose?: Pick<CarState, 'x' | 'y' | 'heading'>) {
    this.surface.setVisible(!!pose)
    if (!pose) return
    const centre = groundPoint(pose.x, pose.y)
    const nearest = Math.round((pose.heading + yaw) * headings / (2 * Math.PI))
    const frame = ((nearest % headings) + headings) % headings
    this.surface.setFrame(frame).setPosition(centre.x, centre.y).setDepth(1 + centre.y / 10000)
  }
}
