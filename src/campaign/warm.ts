// The first time something is drawn the graphics chip has to build what draws it, which holds the picture up: on a phone, for long enough to
// see. So everything an event can show is drawn once while its loading screen is still up. Nothing is downloaded for it.
import type { AppBase, Entity, RenderComponent } from 'playcanvas'

/** Draws one picture with everything in it that there is, whether it is switched on or not and wherever it stands, and leaves all of it as it was. */
export function drawOnce(app: AppBase) {
  const off: Entity[] = [], switchOn = (node: Entity) => {
    // A light more or fewer would build all of it another way.
    if (node.light || node.camera) return
    if (!node.enabled) { off.push(node); node.enabled = true }
    for (const child of node.children) switchOn(child as Entity)
  }
  for (const child of app.root.children) switchOn(child as Entity)
  const all = (app.root.findComponents('render') as RenderComponent[]).flatMap(render => render.meshInstances ?? []), culled = all.map(instance => instance.cull)
  for (const instance of all) instance.cull = false
  app.render()
  all.forEach((instance, i) => { instance.cull = culled[i] })
  for (const node of off.reverse()) node.enabled = false
}
