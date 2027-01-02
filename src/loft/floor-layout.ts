import type { Part } from './route.ts'
import { hatchBridge, forkLane } from './elevation.ts'
import { opening } from './hazards.ts'

// Only the visual construction: the simulation remains the authority on
// traversability. Plan rectangles match the visible fall-off boundaries.
export type FloorRect = { left:number; right:number; near:number; far:number }
export function floorOpenings(part:Part): FloorRect[] {
  if(part.id==='loft-fork') {
    const {left,right,far,outer}=forkLane
    return [{left,right,near:part.sign>0?far:-outer,far:part.sign>0?outer:-far}]
  }
  if(part.id==='hatch-bridge') {
    const {left,right,half,bridgeHalf}=hatchBridge
    return [{left,right,near:-half,far:-bridgeHalf},{left,right,near:bridgeHalf,far:half}]
  }
  if(part.id==='hatch') return [{left:420,right:780,near:-54,far:54}]
  if(part.id==='jump' || part.id==='bypass') return [{left:opening.left,right:opening.right,near:-105,far:105}]
  if(part.id==='boards'||part.id==='gaps') return part.boards.map(board=>({
    left:board.x-70,right:board.x+70,near:board.side<0?-105:0,far:board.side<0?0:105,
  }))
  return []
}
export function floorRects(part:Part): FloorRect[] {
  let rects:FloorRect[]=[{left:0,right:1200,near:-512,far:512}]
  for(const cut of floorOpenings(part)) {
    rects=rects.flatMap(r=>{
      const left=Math.max(r.left,cut.left),right=Math.min(r.right,cut.right)
      const near=Math.max(r.near,cut.near),far=Math.min(r.far,cut.far)
      if(left>=right||near>=far) return [r]
      return [
        {...r,right:left}, {...r,left:right},
        {left,right,near:r.near,far:near}, {left,right,near:far,far:r.far},
      ].filter(x=>x.left<x.right && x.near<x.far)
    })
  }
  return rects
}
