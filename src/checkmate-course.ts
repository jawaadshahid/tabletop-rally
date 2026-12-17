import manifest from './checkmate-course.json' with { type: 'json' }

type Vec = [number, number, number]
type Bounds = [number, number, number, number]
type Shape =
  | { type: 'box'; sizeCm: Vec }
  | { type: 'capsule' | 'cylinder'; radiusCm: number; heightCm?: number; lengthCm?: number }
  | { type: 'compound'; boxes: { centerCm: Vec; sizeCm: Vec }[] }
  | { type: 'surface'; widthCm: number; lengthCm: number; startHeightCm: number; endHeightCm: number }
  | { type: 'surface-with-holes'; heightCm: number; boundsCm: Bounds; holes: { id: string; centerCm: [number, number]; triggerRadiusCm: number }[] }
type Instance = {
  id: string; asset: string; positionCm: Vec; yaw?: number; scale?: Vec; rotation?: Vec
  role: string; collider?: Shape | null
}

export const checkmateUnits = 5.45
export const checkmateLayout = manifest as unknown as {
  instances: Instance[]
  models: Record<string, { collider: Shape | null }>
  route: { centerlineCm: Vec[]; gates: { id: string; centerCm: Vec; halfWidthCm: number }[] }
  jumps: { id:string; gate:string; x:number; z:number; exitZ:number; length:number; width:number; height:number }[]
  maze: { hops: {id:string;x:number;z:number;wall:string}[]; interiorProgressX:[number,number] }
  bridge: { deckBoundsCm:Bounds; boxBoundsCm:Bounds; heightCm:number; maxWeakPanels: number; breakCandidates: { id: string; tiles: string[]; boundsCm: Bounds }[] }
}
export const cm = (length: number) => length * checkmateUnits
const radians = Math.PI / 180
export const checkmatePoints = checkmateLayout.route.centerlineCm.slice(0, -1).map(([x,,y]) => ({x:cm(x),y:cm(y)}))
const [startX,,startY]=checkmateLayout.route.gates[0].centerCm
export const checkmateStart = {x:cm(startX),y:cm(startY+6),heading:-Math.PI/2}

function findGateSample([x,,y]: Vec) {
  let best = 0
  let nearest = Infinity
  for (const [i,a] of checkmatePoints.entries()) {
    const b = checkmatePoints[(i+1)%checkmatePoints.length]
    const dx=b.x-a.x, dy=b.y-a.y
    const t=Math.max(0,Math.min(1,((cm(x)-a.x)*dx+(cm(y)-a.y)*dy)/(dx*dx+dy*dy)))
    const gap=Math.hypot(cm(x)-a.x-t*dx,cm(y)-a.y-t*dy)
    if(gap<nearest){nearest=gap;best=i+t}
  }
  return best % checkmatePoints.length
}
export const checkmateGates = checkmateLayout.route.gates.slice(1).map(gate=>findGateSample(gate.centerCm))
export function checkmateWidth(sample: number) {
  if (sample >= checkmateGates[4] && sample <= checkmateGates[5]) return cm(10)
  return cm(15)
}

export const kitInstances = checkmateLayout.instances.map(item => {
  const [x,z,y] = item.positionCm.map(cm)
  const yaw = (item.yaw ?? item.rotation?.[1] ?? 0)*radians
  return { ...item,x,y,z,yaw,shape:item.collider === undefined ? checkmateLayout.models[item.asset].collider : item.collider }
})
export const movablePieces = kitInstances.filter(item=>item.role==='movable')
export const bridgeTiles = kitInstances.filter(item=>item.role==='bridge-deck')
export const snapshotProps = [...movablePieces,...bridgeTiles]
type KitItem = typeof kitInstances[number]
export function localPoint(item: { x:number; y:number; yaw:number }, x:number, y:number) {
  const dx=x-item.x, dy=y-item.y
  const c=Math.cos(item.yaw), s=Math.sin(item.yaw)
  return {x:dx*c-dy*s,y:dx*s+dy*c}
}
export function fitsBounds(bounds: Bounds,x:number,y:number) {
  return x>=cm(bounds[0]) && x<=cm(bounds[2]) && y>=cm(bounds[1]) && y<=cm(bounds[3])
}
export const breakPanels = checkmateLayout.bridge.breakCandidates.map(panel=>({
  ...panel,contains:(x:number,y:number)=>fitsBounds(panel.boundsCm,x,y),
}))
export type BridgePanel = typeof breakPanels[number]
const surfaces=kitInstances.filter(item=>item.role==='surface')
const maze=kitInstances.find(item=>item.shape?.type==='surface-with-holes')!
export function mazeTrap(x:number,y:number) {
  if (maze.shape?.type!=='surface-with-holes') return false
  return maze.shape.holes.some(hole=>Math.hypot(x-cm(hole.centerCm[0]),y-cm(hole.centerCm[1]))<cm(hole.triggerRadiusCm))
}
export function checkmateSurface(x:number,y:number,maxHeight=Infinity): {height:number;item:KitItem;slope:number} | undefined {
  let best: {height:number;item:KitItem;slope:number} | undefined
  for(const item of surfaces){
    const shape=item.shape
    if (!shape) continue
    let height: number, slope = 0
    if (shape.type==='surface') {
      const local=localPoint(item,x,y), half=cm(shape.lengthCm)/2
      if(Math.abs(local.x)>cm(shape.widthCm)/2 || Math.abs(local.y)>half) continue
      slope=(shape.endHeightCm-shape.startHeightCm)/shape.lengthCm
      height=item.z+cm(shape.startHeightCm)+(local.y+half)*slope
    } else if(shape.type==='surface-with-holes' && fitsBounds(shape.boundsCm,x,y)){
      if(mazeTrap(x,y))continue
      height=item.z+cm(shape.heightCm)
    } else continue
    if(height<=maxHeight&&(!best || height>=best.height))best={height,item,slope}
  }
  const bridgeHeight=cm(checkmateLayout.bridge.heightCm)
  if(bridgeHeight<=maxHeight && fitsBounds(checkmateLayout.bridge.deckBoundsCm,x,y) && (!best || best.height<bridgeHeight)) {
    return {height:bridgeHeight,item:bridgeTiles[0],slope:0}
  }
  return best
}
