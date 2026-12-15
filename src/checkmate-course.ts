import { checkmateLayout as original } from './checkmate-layout.ts'

type Point = [number, number, number]
type Instance = (typeof original.instances)[number]

export const cardGateSamples = { entry:204, exit:228 } as const

export const cardCrossing = {
  name: 'Fixed card ramp crossing',
  widthCm: 27,
  // Ramp up, cross the supported card deck, and roll down into the chicane exit.
  profileCm: [[164,0,-37],[149,6.5,-29.5],[127,6.5,-18.5],[112,0,-11]] as Point[],
}

function reshape(points: Point[], from: number, to: number, controls: Point[]) {
  const last = controls.length - 1
  for (let sample = from; sample <= to; sample++) {
    const at = (sample-from)*last/(to-from)
    const index = Math.min(last-1,Math.floor(at)), t = at-index
    const a = controls[Math.max(index-1,0)], b = controls[index]
    const c = controls[index+1], d = controls[Math.min(index+2,last)]
    points[sample] = b.map((value,axis) => .5 * (
      2*value + (c[axis]-a[axis])*t +
      (2*a[axis]-5*value+4*c[axis]-d[axis])*t*t +
      (3*value-a[axis]-3*c[axis]+d[axis])*t*t*t
    )) as Point
  }
}

const main = original.raceGeometry.main.map(point=>[...point] as Point)
reshape(main,24,96,[main[24],[-1.72,0,.30],[-1.54,0,.15],[-1.32,0,.24],
  [-1.05,0,.20],[-.89,0,-.04],[-.86,0,-.38],[-.73,0,-.69],main[96]])
reshape(main,186,242,[main[186],[1.64,0,-.37],[1.49,0,-.295],[1.32,0,-.21],
  [1.12,0,-.11],[1.06,0,.04],[1.14,0,.19],[1.34,0,.23],main[242]])
const [entry,,exitPlateau,exit] = cardCrossing.profileCm
for (let i=186;i<=242;i++) {
  const [x,,z]=main[i]
  const rampT = ((x*100-entry[0])*(exit[0]-entry[0])+(z*100-entry[2])*(exit[2]-entry[2])) /
    ((exit[0]-entry[0])**2+(exit[2]-entry[2])**2)
  const deckLength = Math.abs(exit[0]-entry[0])
  const lateral = Math.abs((x*100-entry[0])*(exit[2]-entry[2])-(z*100-entry[2])*(exit[0]-entry[0])) /
    Math.hypot(exit[0]-entry[0],exit[2]-entry[2])
  if (lateral > cardCrossing.widthCm/2) continue
  main[i][1] = Math.max(0,Math.min(1,rampT*deckLength/15,(1-rampT)*deckLength/Math.abs(exit[0]-exitPlateau[0])))*.065
}

const skip = (item: Instance) => item.asset === 'Card-house-side' || item.asset === 'Card-house-roof' ||
  item.asset === 'Fanned-card-mat' || item.asset === 'Card-chevron' || item.asset === 'Ivory-checker' ||
  item.asset === 'Letter-turn-marker' || item.asset === 'Scorepad-tab' || item.asset === 'Domino-curb'

export const hiddenCheckmateNodes = original.instances.filter(skip).map(item=>item.name)
const instances = original.instances.filter(item=>!skip(item)).map(item=>{
  if (item.name === 'Nudgeable pawn') return {...item,position:[-1.34,0,.30] as const}
  if (item.name === 'Nudgeable knight') return {...item,position:[-1.79,0,.43] as const}
  if (item.name === 'Snake head sign') return {...item,position:[.76,0,1.32] as const}
  if (item.asset === 'Domino' && 'group' in item && item.group === 'domino-row') {
    const index=Number(item.name.slice('Domino '.length))-1
    return {...item,position:[-.48+index*.054,0,-.98-index*.0034] as const}
  }
  return item
})

export const checkmateFixtures = [
  { name:'Second rook', source:'Rook', position:[-1.04,0,.445], rotation:0, sizeCm:[12.6,11.5,12.6] },
  { name:'Black queen at the board exit', source:'Queen', position:[-1.12,0,-.40], rotation:.4, sizeCm:[13.4,15.8,13.4] },
  { name:'Domino box at bridge entrance', source:'Fixed centre game box 2', position:[.37,0,-.86], rotation:0, sizeCm:[34,9.9,16] },
  { name:'Card case at the entry', source:'Fixed centre game box 6', position:[1.83,0,-.19], rotation:-.46, sizeCm:[27,11.2,14] },
  { name:'Card case inside the turn', source:'Fixed centre game box 4', position:[1.34,0,-.42], rotation:.46, sizeCm:[26,8.6,12] },
  { name:'Card case at the exit', source:'Fixed centre game box 8', position:[1.43,0,.03], rotation:-.04, sizeCm:[30,9.9,12] },
  { name:'Card box beyond the ramp', source:'Fixed centre game box 3', position:[.72,0,-.03], rotation:.36, sizeCm:[27,11.2,16] },
  { name:'Game box beside ladder approach', source:'Fixed centre game box 7', position:[1.44,0,.49], rotation:.36, sizeCm:[30,8.6,15] },
  { name:'Scorepad box at tray approach', source:'Fixed centre game box 1', position:[.46,0,1.31], rotation:-.28, sizeCm:[24,8.6,13] },
] satisfies {name:string;source:string;position:Point;rotation:number;sizeCm:Point}[]

export const checkmateLayout = {...original, instances, raceGeometry:{...original.raceGeometry,main}}