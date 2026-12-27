import { Application, Asset, Color, Entity, StandardMaterial, type RenderComponent } from 'playcanvas'
import { garageCars, type GarageCarModel } from './garage/cars.ts'
import type { GarageWorld } from './garage/garage-physics.ts'
import { releaseRenderer } from './release-renderer.ts'
import type { roomCamera } from './room-camera.ts'

// Garage models use ten game units per authored metre. Put scaling on a child
// so the track can still animate the parent during falls.
export async function driverModels(app: Application, colours: number[], scale: number) {
  const kits = new Map<string, Promise<{ instantiateRenderEntity(): Entity }>>()
  const cars = colours.map((_, i) => {
    const node = new Entity('Driver ' + (i + 1), app)
    app.root.addChild(node)
    return node
  })
  const paints: StandardMaterial[][] = []
  async function setCar(i: number, model: GarageCarModel) {
    if (!kits.has(model.model)) {
      const asset = new Asset(model.name, 'container', { url: model.model })
      app.assets.add(asset)
      kits.set(model.model, new Promise((resolve, reject) => {
        asset.once('load', () => resolve(asset.resource as unknown as { instantiateRenderEntity(): Entity }))
        asset.once('error', error => { kits.delete(model.model); reject(error) })
        app.assets.load(asset)
      }))
    }
    const body = (await kits.get(model.model)!).instantiateRenderEntity()
    const size = 10 * scale
    body.setLocalScale(size, size, size)
    const materials = new Map<StandardMaterial, StandardMaterial>()
    for (const component of body.findComponents('render') as RenderComponent[]) {
      for (const instance of component.meshInstances ?? []) {
        const source = instance.material as StandardMaterial
        if (source.name !== 'Paint') continue
        if (!materials.has(source)) {
          const paint = source.clone()
          const c = model.tint
          paint.diffuse = new Color((c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255)
          paint.clearCoat = model.satin ? .25 : 1
          paint.clearCoatGloss = model.satin ? .65 : .96
          paint.update()
          materials.set(source, paint)
        }
        instance.material = materials.get(source)!
      }
    }
    cars[i].children[0]?.destroy()
    paints[i]?.forEach(paint => paint.destroy())
    paints[i] = [...materials.values()]
    cars[i].addChild(body)
  }
  await Promise.all(colours.map((tint, i) => setCar(i, { ...garageCars[0], tint })))
  return { cars, setCar }
}

// Serialize swaps per slot so a slow model download cannot override a newer selection.
export function roomModels(draw: ReturnType<typeof roomCamera>, setCar: (slot: number, model: GarageCarModel) => Promise<void>, colours: number[], world: GarageWorld, app: Application) {
  const current = colours.map(() => 0)
  const busy = new Set<number>()
  const syncModels = (frame: Parameters<typeof draw>[0]) => {
    frame.desk?.models.forEach(([slot, index]) => {
      const model = garageCars[index]
      if (!model || current[slot] === index || busy.has(slot)) return
      busy.add(slot)
      void setCar(slot, { ...model, id: model.id + '-' + slot, tint: colours[slot] })
        .then(() => { current[slot] = index })
        .catch(error => { console.warn('Car unavailable', error); current[slot] = index })
        .finally(() => busy.delete(slot))
    })
  }
  const render = (...args: Parameters<typeof draw>) => {
    syncModels(args[0])
    return draw(...args)
  }
  return Object.assign(render, { world, syncModels, release: () => releaseRenderer(app) })
}
