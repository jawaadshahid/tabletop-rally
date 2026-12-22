// A car comes out of Blender in some 35 pieces but only a dozen materials. Every piece is a separate
// instruction to the graphics chip, twice over with the shadows, and four cars of them are hard on a
// phone. Nothing on a car moves on its own, so the pieces that share a material are joined on loading.
import { Mat3, Mat4, Mesh, Vec3 } from 'playcanvas'
import type { Entity, GraphicsDevice, Material, RenderComponent } from 'playcanvas'

export type JoinedPart = { mesh: Mesh; material: Material }

/** One mesh for each material of a model, in the model's own frame. The model itself is left as it was. */
export function joinParts(device: GraphicsDevice, model: Entity): JoinedPart[] {
  const groups = new Map<Material, { positions: number[]; normals: number[]; uvs: number[]; indices: number[] }>()
  const home = new Mat4().copy(model.getWorldTransform()).invert(), place = new Mat4(), tilt = new Mat3(), v = new Vec3()
  for (const render of model.findComponents('render') as RenderComponent[]) {
    for (const { mesh, material, node } of render.meshInstances ?? []) {
      if (!mesh || !material) continue
      let into = groups.get(material)
      if (!into) groups.set(material, into = { positions: [], normals: [], uvs: [], indices: [] })
      const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = []
      mesh.getPositions(positions)
      mesh.getNormals(normals)
      mesh.getUvs(0, uvs)
      mesh.getIndices(indices)
      place.mul2(home, node.getWorldTransform())
      tilt.invertMat4(place).transpose()
      const first = into.positions.length / 3
      for (let i = 0; i < positions.length; i += 3) {
        place.transformPoint(v.set(positions[i], positions[i + 1], positions[i + 2]), v)
        into.positions.push(v.x, v.y, v.z)
        tilt.transformVector(v.set(normals[i], normals[i + 1], normals[i + 2]), v).normalize()
        into.normals.push(v.x, v.y, v.z)
      }
      for (const uv of uvs) into.uvs.push(uv)
      // A mirrored piece turns its triangles inside out.
      const [b, c] = place.scaleSign < 0 ? [2, 1] : [1, 2]
      for (let i = 0; i < indices.length; i += 3) into.indices.push(first + indices[i], first + indices[i + b], first + indices[i + c])
    }
  }
  return [...groups].map(([material, { positions, normals, uvs, indices }]) => {
    const mesh = new Mesh(device)
    mesh.setPositions(positions)
    mesh.setNormals(normals)
    mesh.setUvs(0, uvs)
    mesh.setIndices(indices)
    mesh.update()
    return { mesh, material }
  })
}
