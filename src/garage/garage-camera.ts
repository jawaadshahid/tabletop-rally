type View = { x: number; y: number; z: number }
type CameraCar = View & { heading: number; vx: number; vy: number; phase?: string }

/** Garage drops may land safely. Follow the rendered car, not the surface
 * underneath it, until physics confirms a crash. Snap only on a regrid or recovery. */
export function followGarageCar(view: View, car: CameraCar, delta: number, reset = false) {
  if (!reset && car.phase === 'crashed') return
  const blend = reset ? 1 : 1 - Math.exp(-Math.min(delta, 50) / 130)
  const lead = 35 + Math.min(50, Math.hypot(car.vx, car.vy) / 7)
  view.x += (car.x + Math.cos(car.heading) * lead - view.x) * blend
  view.y += (car.y + Math.sin(car.heading) * lead - view.y) * blend
  view.z += (car.z - view.z) * blend
}
