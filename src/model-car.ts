import Phaser from 'phaser'

// Coordinates are in simulation units: nose forward on X, height above the road on Z.
type Point = [number, number, number]
type Face = { points: Point[]; colour: number }

function shell(faces: Face[], lower: Point[], upper: Point[], lid: number, sides: number[]) {
  faces.push({ points: upper, colour: lid })
  for (let i = 0; i < lower.length; i++) {
    const next = (i + 1) % lower.length
    faces.push({ points: [lower[i], lower[next], upper[next], upper[i]], colour: sides[i % sides.length] })
  }
}

function rectangle(back: number, nose: number, width: number, z: number): Point[] {
  return [[back, -width, z], [nose, -width, z], [nose, width, z], [back, width, z]]
}

function model(remote: boolean) {
  const faces: Face[] = []
  const paint = remote ? 0x65c7ff : 0xffa948
  const trim = remote ? 0x357eb2 : 0xb55c2e
  // Four exposed tyres fit inside the existing 38 × 20 collision footprint.
  for (const x of [-12, 11]) {
    for (const y of [-8, 8]) {
      const wheel = (z: number) => rectangle(x - 4, x + 4, 2, z).map(([a,b,c]): Point => [a,b+y,c])
      shell(faces, wheel(0), wheel(5), 0x343c40, [0x202529])
    }
  }
  shell(faces, rectangle(-18, 18, 8, 2), rectangle(-19, 19, 8, 6), paint, [trim])
  shell(faces, rectangle(-11, 7, 7, 6), rectangle(-7, 2, 5.6, 11),
    paint, [0x28454e, 0x85bbc3, 0x365963, 0x476a74])
  for (const y of [-5, 5]) {
    for (const [x, colour] of [[16, 0xffedb3], [-19, 0xf05549]]) {
      faces.push({ points: rectangle(x, x+3, 1.7, 6.1).map(([a,b,c]) => [a,b+y,c]), colour })
    }
  }
  return faces
}

export const drivingTilt = Math.PI / 6
export const isometricTilt = Math.acos(1 / Math.sqrt(3))

export function groundPoint(x: number, y: number, yaw: number) {
  return { x: x * Math.cos(yaw) - y * Math.sin(yaw), y: x * Math.sin(yaw) + y * Math.cos(yaw) }
}

export class ModelCar {
  private readonly faces: Face[]
  private readonly surface: Phaser.GameObjects.Graphics
  private heading = NaN
  private tilt = NaN

  constructor(scene: Phaser.Scene, remote: boolean) {
    this.faces = model(remote)
    this.surface = scene.add.graphics()
  }

  draw(pose: Phaser.GameObjects.Graphics, enabled: boolean, tilt: number, yaw: number) {
    this.surface.setVisible(enabled && pose.visible)
    pose.setAlpha(enabled ? 0 : 1)
    if (!this.surface.visible) return
    const centre = groundPoint(pose.x, pose.y, yaw)
    this.surface.setPosition(centre.x, centre.y).setDepth(1 + centre.y / 10000)
    if (this.heading === (pose.rotation + yaw) && this.tilt === tilt) return
    this.heading = (pose.rotation + yaw)
    this.tilt = tilt
    const c = Math.cos(this.heading), s = Math.sin(this.heading)
    const ct = Math.cos(tilt), st = Math.sin(tilt)
    const g = this.surface.clear()
    g.fillStyle(0x191616, 0.30).fillEllipse(2, 3, 39 * Math.abs(c) + 19 * Math.abs(s),
      19 * Math.abs(c) + 36 * Math.abs(s))
    // Cull back faces, then paint visible convex surfaces from far to near.
    const projected = this.faces.map(face => {
      let depth = 0
      const points = face.points.map(([x, y, z]) => {
        const groundY = x * s + y * c
        depth += groundY * st + z * ct
        return { x: x * c - y * s, y: groundY - z * st / ct }
      })
      return { points, depth: depth / points.length, colour: face.colour }
    })
    projected.sort((a,b) => a.depth - b.depth)
    for (const {points, colour} of projected) {
      const [a,b,c] = points
      if ((b.x-a.x)*(c.y-a.y) <= (b.y-a.y)*(c.x-a.x)) continue
      g.fillStyle(colour).fillPoints(points, true)
    }
  }
}
