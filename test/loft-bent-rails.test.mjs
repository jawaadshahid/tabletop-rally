import assert from 'node:assert/strict'
import { test } from 'node:test'
import * as pc from 'playcanvas'
import { bentRails, warmBentRails } from '../src/loft/bent-rails.ts'
import { firstSection, section } from '../src/loft/route.ts'

// NullGraphicsDevice exercises real PlayCanvas geometry and ownership, not rendering.
test('Bent timbers reuse four meshes per path across mirrors, retirement and replay', () => {
  const canvas = {id:'loft',width:4,height:4}
  const app = new pc.AppBase(canvas)
  const options = new pc.AppOptions()
  options.graphicsDevice = new pc.NullGraphicsDevice(canvas)
  options.componentSystems = [pc.RenderComponentSystem]
  app.init(options)
  const beam = new pc.StandardMaterial(), batten = new pc.StandardMaterial()
  const samples = new pc.Entity()
  app.root.addChild(samples)
  warmBentRails(app,samples,beam,batten)
  const meshes = samples.children.flatMap(n=>n.render.meshInstances.map(mi=>mi.mesh))
  assert.equal(meshes.length,8)
  for (const mesh of meshes) {
    const positions = [], indices = [], normals = []
    mesh.getPositions(positions)
    mesh.getNormals(normals)
    mesh.getIndices(indices)
    assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite))
    for (let i=0;i<indices.length;i+=3) {
      const [a,b,c] = indices.slice(i,i+3).map(k=>new pc.Vec3(...positions.slice(k*3,k*3+3)))
      const normal = new pc.Vec3().cross(b.sub(a),c.sub(a))
      assert.ok(normal.length()>1e-4 && normal.y>=-1e-5, 'Collapsed or inverted rail face')
    }
  }
  samples.destroy()
  for (const id of ['rafters','chicane']) {
    const signs = new Set()
    for (let seed=0;seed<16;seed++) {
      const part = section(seed,firstSection(seed,id))
      const root = new pc.Entity()
      app.root.addChild(root)
      bentRails(app,root,part,beam,batten)
      const rail = root.children[0]
      signs.add(rail.getLocalScale().z)
      assert.equal(rail.getLocalScale().z,part.sign)
      assert.equal(rail.render.meshInstances.length,4)
      for (const instance of rail.render.meshInstances) {
        assert.ok(meshes.includes(instance.mesh))
        assert.equal(instance.mesh.refCount,2)
      }
      root.destroy()
      for (const mesh of meshes) assert.equal(mesh.refCount,1)
    }
    assert.equal(signs.size,2)
  }
  app.destroy()
  for (const mesh of meshes) assert.equal(mesh.refCount,0)
})
