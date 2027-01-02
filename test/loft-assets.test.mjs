import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'
import {section,firstSection} from '../src/loft/route.ts'
import {backdrop,cartonSize} from '../src/loft/storage-layout.ts'

function kit(name) {
  const file=readFileSync(new URL('../src/assets/loft/'+name+'.glb',import.meta.url))
  assert.equal(file.toString('ascii',0,4),'glTF')
  assert.equal(file.readUInt32LE(8),file.length)
  return {size:file.length,json:JSON.parse(file.toString('utf8',20,20+file.readUInt32LE(12)))}
}
function triangles(json,name) {
  const node=json.nodes.find(n=>n.name===name)
  assert.ok(node, 'Expected '+name)
  return json.meshes[node.mesh].primitives.reduce((sum,pr)=>sum+json.accessors[pr.indices].count/3,0)
}
test('Loft shared toy kit retains the three original silhouettes within the preview transfer ceiling',()=>{
  const {size,json}=kit('loft-toys')
  assert.ok(size<=350_000)
  assert.deepEqual(json.nodes.map(n=>n.name).sort(),['Engine','Rocking horse','thrown_die.0'].sort())
  assert.ok(triangles(json,'Rocking horse')<=3000)
  assert.ok(triangles(json,'Engine')<=1400)
  assert.equal(triangles(json,'thrown_die.0'),276)
})
test('Loft reusable floor and carton kit contains only shared geometry and finishes',()=>{
  const {size,json}=kit('loft-finishes')
  assert.ok(size<=550_000)
  assert.ok(triangles(json,'LoftCarton')<1000)
  assert.equal(triangles(json,'LoftFloor'),2)
  assert.equal(json.images.length,9)
  assert.ok(triangles(json,'LoftCrate')<=1200)
  assert.ok(triangles(json,'LoftBooks')<=1000)
  assert.ok(triangles(json,'LoftBooksAlt')<=1000)
  assert.ok(triangles(json,'LoftCase')<=2000)
})
test('Regular Loft walls never intersect neighbouring storage objects across mirrored seeds',()=>{
  for(const id of ['box','luggage','joists','sprint','slalom','tunnel','hatch','jump','packing','rollers','boards','gaps','bypass','shelves','island','lamps','tapes','insulation']) for(let seed=0;seed<100;seed++) {
    const part=section(seed,firstSection(seed,id))
    const count=part.gap?16:24
    for(let i=0;i<count;i++) {
      const a=part.walls[i],sa=cartonSize(part,i)
      assert.ok(sa.w>28)
      assert.ok(sa.w<=a.length*2 && sa.d<=a.width*2)
      for(let j=i+1;j<count;j++) {
        const b=part.walls[j],sb=cartonSize(part,j)
        const dx=b.x-a.x,dy=b.y-a.y
        const gap=Math.max(...[a.heading,a.heading+Math.PI/2,b.heading,b.heading+Math.PI/2].map(h=>{
          const reach=(w,s)=>Math.abs(Math.cos(h-w.heading))*s.w/2+Math.abs(Math.sin(h-w.heading))*s.d/2
          return Math.abs(dx*Math.cos(h)+dy*Math.sin(h))-reach(a,sa)-reach(b,sb)
        }))
        assert.ok(gap>=1.9,`seed ${seed}, cartons ${i}, ${j} overlap`)
      }
    }
  }
})

test('Loft hazard silhouettes and fibre texture fit the small shared kit ceiling',()=>{
  const {size,json}=kit('loft-hazards')
  assert.ok(size<=180_000)
  assert.ok(triangles(json,'LoftVHS')<=1100)
  assert.ok(triangles(json,'LoftPendant')<=800)
  assert.ok(triangles(json,'LoftPaperRoll')<=700)
  assert.ok(triangles(json,'LoftPackingScatter')<=1600)
  assert.ok(triangles(json,'LoftInsulation')<=250)
  assert.equal(json.images.length,1)
})
test('Rear storage clusters remain outside and separated from every solid wall',()=>{
  for(const id of ['box','luggage','shelves','insulation','hatch','jump','slalom','island'])for(let seed=0;seed<100;seed++){
    const part=section(seed,firstSection(seed,id))
    const props=[3,8,15,20].map(i=>backdrop(part,i)).filter(Boolean)
    for(let i=0;i<props.length;i++)for(let j=i+1;j<props.length;j++){
      const a=props[i],b=props[j],dx=b.x-a.x,dy=b.y-a.y
      const gap=Math.max(...[a.heading,a.heading+Math.PI/2,b.heading,b.heading+Math.PI/2].map(h=>{
        const reach=p=>Math.abs(Math.cos(h-p.heading))*p.w/2+Math.abs(Math.sin(h-p.heading))*p.d/2
        return Math.abs(dx*Math.cos(h)+dy*Math.sin(h))-reach(a)-reach(b)
      }))
      assert.ok(gap>1)
    }
  }
})
