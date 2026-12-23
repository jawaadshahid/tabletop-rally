// Has the graphics card build everything the race can show while the loading screen is still up. The engine builds a shader
// the first time a thing is drawn, and on a phone that stops the game for up to half a second.
import type { AppBase, CameraComponent, Entity, LightComponent, RenderComponent } from 'playcanvas'

/**
 * The engine throws a material's shader away whenever a strength reaches or leaves exactly 0 or 1. Kept a hair inside, a
 * light can blink and a shadow can fade without that.
 */
export const inside = (value: number) => Math.max(.001, Math.min(.999, value))

/** Draws one picture with everything in it, wherever it is and even if it is switched off now, then puts all of it back. */
export function drawEverything(app: AppBase, camera: CameraComponent, light: LightComponent) {
  const hidden = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => {
    const off: Entity[] = []
    for (let node = render.entity as Entity | null; node && node !== app.root as unknown; node = node.parent as Entity | null) if (!node.enabled) off.push(node)
    return off
  })
  const culling = camera.frustumCulling, reach = light.shadowDistance
  for (const node of hidden) node.enabled = true
  camera.frustumCulling = false
  light.shadowDistance = 20       // metres: things far from the car throw their shadow too
  app.render()
  light.shadowDistance = reach
  camera.frustumCulling = culling
  for (const node of hidden) node.enabled = false
}
