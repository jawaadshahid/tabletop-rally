// The first time something is drawn the graphics chip has to build what draws it, which holds the picture up: on a phone, for long enough to
// see. So everything an event can show is drawn once while its loading screen is still up. Nothing is downloaded for it.
import { StandardMaterial } from 'playcanvas'
import type { AppBase, CameraComponent, Entity, RenderComponent } from 'playcanvas'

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
  // What no light falls on is built under a name that depends on what the engine happened to look at just before it, so that it can be built again
  // later, just the same, in the middle of a drive. Here it always has the one name.
  for (const material of new Set(all.map(instance => instance.material))) if (material instanceof StandardMaterial && !material.useLighting && !material.onUpdateShader) {
    material.onUpdateShader = options => { options.litOptions.lightMaskDynamic = true as never; return options }
    material.clearVariants()
  }
  app.render()
  // In the Garage a phone that cannot keep up is given a picture that is not sharpened (setPicture in garage-render.ts), which is put together another way.
  for (const camera of app.root.findComponents('camera') as CameraComponent[]) for (const { composePass: last } of camera.framePasses as { composePass?: { effects: { id: string }[] } }[]) {
    const whole = [...last?.effects ?? []], plain = whole.filter(effect => effect.id !== 'cas')
    if (!last || plain.length === whole.length) continue
    last.effects = plain
    app.render()
    last.effects = whole
  }
  all.forEach((instance, i) => { instance.cull = culled[i] })
  for (const node of off.reverse()) node.enabled = false
}
