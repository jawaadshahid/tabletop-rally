import * as pc from 'playcanvas'
import { chicane, rafters } from './path.ts'
import type { Part } from './route.ts'

type Path = NonNullable<Part['path']>
type Point = [number, number, number]
type Colour = [number, number, number, number]

// One indexed mesh per finish, including both sides of the track. Separate
// vertices on the two sides of each chamfer keep the timber edges crisp.
class Surface {
  positions: number[] = []
  uvs: number[] = []
  colours: number[] = []
  indices: number[] = []

  vertex(p: Point, colour?: Colour) {
    if (colour) this.colours.push(...colour)
    return this.positions.push(...p) / 3 - 1
  }

  quad(a: number, b: number, c: number, d: number, reverse: boolean) {
    if (reverse) this.indices.push(a,d,c,a,c,b)
    else this.indices.push(a,b,c,a,c,d)
  }

  mesh(device: pc.GraphicsDevice) {
    const mesh = new pc.Mesh(device)
    const normals = pc.calculateNormals(this.positions,this.indices)
    mesh.setPositions(this.positions)
    mesh.setNormals(normals)
    if (this.uvs.length) {
      mesh.setUvs(0,this.uvs)
      mesh.setVertexStream(pc.SEMANTIC_TANGENT,pc.calculateTangents(this.positions,normals,this.uvs,this.indices),4)
    }
    if (this.colours.length) mesh.setColors32(this.colours)
    mesh.setIndices(this.indices)
    mesh.update()
    return mesh
  }
}

// The wall rectangles lap by 20 units at each end. Intersect their inside
// lines at each join instead of drawing the projecting corners. The foot is
// 132 - 32 = 100 from the centreline, exactly the original collision face.
// Keeping the back at 132 avoids folding the strip inside the 145-unit turn.
function joins(path: Path, side: number) {
  const segments = path.segments
  const last = segments.at(-1)!
  return Array.from({length:segments.length+1},(_,i) => {
    const before = segments[Math.max(0,i-1)]
    const after = segments[i] ?? last
    const x = segments[i]?.x ?? last.x + last.ux*last.size
    const z = segments[i]?.y ?? last.y + last.uy*last.size
    const k = side / (1 + before.ux*after.ux + before.uy*after.uy)
    const dx = -k*(before.uy+after.uy), dz = k*(before.ux+after.ux)
    return (distance: number, height: number): Point => [x+dx*distance,height,z+dz*distance]
  })
}

// A blued steel repair plate with two brass hex heads. Fit entirely on one
// length of timber so its corners can't stick out on the tighter bends.
function plate(metal: Surface, x: number, z: number, ux: number, uy: number) {
  function at(u: number, v: number, height: number, colour: Colour) {
    return metal.vertex([x+ux*u-uy*v,height,z+uy*u+ux*v],colour)
  }
  const rim: Colour = [65,61,57,255], face: Colour = [107,119,120,255]
  const brass: Colour = [239,192,112,255], patina: Colour = [126,87,46,255]
  const corners = [[-7,-11],[-7,11],[7,11],[7,-11]]
  const base = corners.map(([a,b])=>at(a,b,32,rim))
  const top = corners.map(([a,b])=>at(a*.85,b*.91,33.5,face))
  for(let i=0;i<4;i++) {
    const j = (i+1)%4
    metal.quad(base[i],base[j],top[j],top[i],false)
  }
  metal.quad(top[0],top[1],top[2],top[3],false)
  for (const y of [-5.7,5.7]) {
    function ring(r: number, h: number, colour: Colour) {
      return Array.from({length:6},(_,i)=>at(r*Math.cos(i*Math.PI/3),y-r*Math.sin(i*Math.PI/3),h,colour))
    }
    const foot = ring(3.1,33.5,patina), cap = ring(2.1,35.2,brass)
    for(let i=0;i<6;i++) {
      const j = (i+1)%6
      metal.quad(foot[i],foot[j],cap[j],cap[i],false)
    }
    metal.quad(cap[0],cap[1],cap[2],cap[3],false)
    metal.quad(cap[3],cap[4],cap[5],cap[0],false)
  }
}

function railSurfaces(path: Path) {
  const pine = new Surface(), dark = new Surface(), metal = new Surface(), shade = new Surface()
  // Distance from centreline, height and finish of the face leading to the next point.
  const profile: [number,number,Surface][] = [
    [100,0,dark],[100,24,pine],[102,26,dark],[104,26,dark],[104,30,pine],
    [106,32,pine],[128,32,pine],[130,30,dark],[130,24,dark],[132,24,dark],[132,0,dark],
  ]
  for (const side of [-1,1]) {
    const points = joins(path,side)
    let length = 0, previousPlate = -100
    for (const [i,segment] of path.segments.entries()) {
      const a = points[i], b = points[i+1]
      const start = a(117,0), end = b(117,0)
      const size = Math.hypot(end[0]-start[0],end[2]-start[2])
      // Advance the grain by actual distance along this rail, not distance
      // along the centreline, which stretches the grain on outside bends.
      for(let j=0;j<profile.length-1;j++) {
        const [d,h,wood] = profile[j], [next,rise] = profile[j+1]
        const u = length/190, v = ((j + side + 2)%4)*.25+.02
        const tu = u+size/190, tv = v+Math.hypot(next-d,rise-h)/122
        wood.uvs.push(u,v,u,tv,tu,tv,tu,v)
        wood.quad(wood.vertex(a(d,h)),wood.vertex(a(next,rise)),
          wood.vertex(b(next,rise)),wood.vertex(b(d,h)),side<0)
      }
      const mid = length+size*.5
      if (size>24 && mid-previousPlate>116) {
        plate(metal,(start[0]+end[0])/2,(start[2]+end[2])/2,segment.ux,segment.uy)
        previousPlate = mid
      }
      length += size

      // Feathered contact on the floor only. The outer fade stops before
      // the smallest radius so neighbouring triangles cannot cross.
      for (const [edge,fade] of [[100,89],[132,140]]) {
        const near: Colour = [255,255,255,113], far: Colour = [255,255,255,0]
        shade.quad(shade.vertex(a(edge,.31),near),shade.vertex(a(fade,.31),far),
          shade.vertex(b(fade,.31),far),shade.vertex(b(edge,.31),near),side*(fade-edge)<0)
      }
    }
  }
  return [pine,dark,metal,shade]
}

const cache = new WeakMap<pc.Application,Map<string,pc.Entity>>()
function templates(app: pc.Application, beam: pc.StandardMaterial, batten: pc.StandardMaterial) {
  const existing = cache.get(app)
  if (existing) return existing
  const metal = new pc.StandardMaterial()
  metal.diffuse.set(1,1,1)
  metal.diffuseVertexColor = true
  metal.useMetalness = true
  metal.metalness = .32
  metal.gloss = .48
  metal.update()
  const shade = new pc.StandardMaterial()
  shade.useLighting = shade.useSkybox = shade.depthWrite = false
  shade.blendType = pc.BLEND_NORMAL
  shade.opacityVertexColor = true
  shade.opacityVertexColorChannel = 'a'
  shade.diffuse.fromString('#412b1c')
  shade.update()
  const materials = [beam,batten,metal,shade]
  const rails = new Map<string,pc.Entity>()
  for (const make of [rafters,chicane]) {
    const node = new pc.Entity('Bent loft timbers')
    const meshInstances = railSurfaces(make(1)).map((surface,i) =>
      new pc.MeshInstance(surface.mesh(app.graphicsDevice),materials[i],node))
    node.addComponent('render',{meshInstances,castShadows:false})
    rails.set(make===rafters?'rafters':'chicane',node)
  }
  cache.set(app,rails)
  // Templates retain one mesh reference while retired section clones release
  // theirs through PlayCanvas. Destroy only the two finishes owned here.
  app.once('destroy',()=>{
    for (const node of rails.values()) node.destroy()
    metal.destroy()
    shade.destroy()
    cache.delete(app)
  })
  return rails
}

export function warmBentRails(app: pc.Application, root: pc.Entity, beam: pc.StandardMaterial, batten: pc.StandardMaterial) {
  for (const rail of templates(app,beam,batten).values()) root.addChild(rail.clone())
}

export function bentRails(app: pc.Application, root: pc.Entity, part: Part, beam: pc.StandardMaterial, batten: pc.StandardMaterial) {
  const rail = templates(app,beam,batten).get(part.id)!.clone()
  rail.setLocalScale(1,1,part.sign)
  root.addChild(rail)
}
