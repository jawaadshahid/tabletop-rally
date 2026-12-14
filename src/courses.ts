import { checkmateGates, checkmateHeight, checkmatePoints, checkmateStartSample } from './checkmate-route.ts'
import { cameraPitch } from './isometric.ts'
import { deskGates, deskPoints, deskScale, deskSurface } from './desk-drop.ts'
import { centerline, nearestRoad, outerWallDistance, wallDistance } from './track.ts'

export type Point = { x: number; y: number }
type Prop = { kind: 'plate' | 'book' | 'shell' | 'ball' | 'piece' | 'pot' | 'tool'; x: number; y: number; radius: number }
type Span = { from: number; to: number }
type Portal = { entrance: number; exit: number }
type Zone = Point & { radius: number }

function sampleLoop(vertices: number[][]) {
  return vertices.flatMap(([x, y], i) => {
    const [px, py] = vertices.at(i - 1)!
    const [nx, ny] = vertices[(i + 1) % vertices.length]
    return Array.from({ length: 12 }, (_, sample) => {
      const t = sample / 12
      const s = 1 - t
      return { x: s * s * (px+x)/2 + 2*s*t*x + t*t*(nx+x)/2,
        y: s*s*(py+y)/2 + 2*s*t*y + t*t*(ny+y)/2 }
    })
  })
}

const themes = {
  workshop: ['Workshop Circuit', 'Workbench', '#b68460', '#303739', '#ffba76', 'tool'],
  dinner: ['Dinner Dash', 'Dining table & floor', '#4d2939', '#e5b977', '#ff816f', 'plate'],
  desk: ['Desk Drop', 'Split-level study desks', '#34345d', '#b28c68', '#c2b0ff', 'book'],
  beach: ['Dune Run', 'Beach & boardwalk', '#358691', '#e4bd79', '#ffe397', 'shell'],
  pockets: ['Pocket Circuit', 'Snooker & games room', '#173838', '#377662', '#70e6bd', 'ball'],
  games: ['Checkmate Chase', 'Games table', '#352a51', '#b38d75', '#f8b5d4', 'piece'],
  garden: ['Garden Switchback', 'Garden & raised beds', '#324c37', '#a9976b', '#c8e692', 'pot'],
  garage: ['Workbench Relay', 'Workshop & tool trays', '#433751', '#89878e', '#ffbb78', 'tool'],
} as const

export type CourseId = keyof typeof themes
export const defaultCourse: CourseId = 'workshop'
export function isCourseId(value: unknown): value is CourseId {
  return typeof value === 'string' && Object.hasOwn(themes, value)
}

type Definition = {
  vertices: number[][]
  bridge?: Span
  high?: Span
  spill?: number
  portal?: Portal
  solid?: number
}

const definitions: Record<Exclude<CourseId,'workshop'|'desk'>,Definition> = {
  dinner: { vertices:[[420,550],[650,290],[1570,290],[2400,500],[2750,1000],[2480,1820],[1540,2000],[1400,1320],[890,1580],[370,1430]], high:{from:0,to:40}, spill:86, solid:63 },
  beach: { vertices:[[430,750],[660,350],[1810,290],[2680,580],[2870,1130],[2420,1690],[2060,1300],[1530,1750],[730,1960],[350,1520]], bridge:{from:38,to:52}, spill:80, solid:101 },
  pockets: { vertices:[[390,670],[650,310],[1620,300],[2480,400],[2780,1070],[2670,1770],[2080,2090],[1320,2030],[1480,1430],[830,1520],[360,1250]], portal:{entrance:54,exit:66}, solid:100 },
  games: { vertices:[[410,650],[670,310],[1750,280],[2640,490],[2320,1070],[2840,1510],[2540,2050],[1700,2020],[1520,1430],[940,1790],[390,1600]], solid:56, spill:83 },
  garden: { vertices:[[460,510],[700,280],[1620,300],[2600,420],[2850,990],[2390,1480],[1730,1120],[1650,1980],[820,2080],[350,1550],[790,1100]], bridge:{from:83,to:93}, high:{from:85,to:104}, solid:55 },
  garage: { vertices:[[430,670],[650,330],[1670,300],[2560,435],[2760,920],[2280,1320],[2740,1700],[2180,2110],[1090,2080],[550,1800],[370,1170]], bridge:{from:46,to:55}, spill:103, solid:81 },
}

export function pose(points: Point[], sample: number, lateral = 0) {
  const index = (Math.floor(sample) + points.length) % points.length
  const a = points[index], b = points[(index+1)%points.length]
  const heading = Math.atan2(b.y-a.y,b.x-a.x)
  const t = sample-Math.floor(sample)
  return { x:a.x+(b.x-a.x)*t-Math.sin(heading)*lateral, y:a.y+(b.y-a.y)*t+Math.cos(heading)*lateral, heading }
}

export function project(points: Point[], x: number, y: number, from = 0, to = points.length - 1) {
  let best = Infinity
  let sample = 0
  for (let i = from; i <= to; i++) {
    const a = points[i % points.length], b = points[(i+1)%points.length]
    const dx = b.x-a.x, dy = b.y-a.y
    const t = Math.max(0,Math.min(1,((x-a.x)*dx+(y-a.y)*dy)/(dx*dx+dy*dy)))
    const distance = (x-a.x-dx*t)**2+(y-a.y-dy*t)**2
    if (distance < best) { best=distance; sample=i+t }
  }
  return { distance:Math.sqrt(best), sample:sample % points.length }
}

function elevation(span: Span | undefined, sample: number) {
  if (!span) return 0
  return 158 * Math.max(0,Math.min(1,(sample-span.from)/8,(span.to-sample)/8))
}

function course(id: CourseId) {
  const [name, setting, backdrop, road, accent, kind] = themes[id]
  const desk = id === 'desk'
  const games = id === 'games'
  const spec = desk || games || id === 'workshop' ? undefined : definitions[id]
  const points = desk ? deskPoints : games ? checkmatePoints : spec ? sampleLoop(spec.vertices) : centerline
  const bridge = spec?.bridge
  const portal = spec?.portal
  const props: Prop[] = spec ? [7,27,47,73,94,110].map((sample, i) => {
    const p = pose(points, sample % points.length, i%2 ? -145 : 145)
    return { kind, x:p.x, y:p.y, radius:42 + i%3*12 }
  }) : []
  const hazard = (sample: number | undefined, lateral: number, radius: number): Zone | undefined => {
    if (sample === undefined) return
    const { x, y } = pose(points,sample,lateral)
    return { x,y,radius }
  }
  const gateSamples = desk ? deskGates : games ? checkmateGates : spec ? Array.from({length: Math.ceil(points.length / 6)},(_,i)=>(19+i*6)%points.length)
    .filter(sample => sample !== 13 && !(portal && sample > portal.entrance-4 && sample < portal.exit+3)) : [64,88,112,136,152,8,24,40]
  const widthAt = (sample: number): number => bridge && sample >= bridge.from && sample < bridge.to ? 58 : desk ? 42 : games ? 67 : 91
  const locate = (x: number,y: number) => project(points,x,y)
  const length = points.reduce((total,p,i) => total + Math.hypot(p.x-points[(i+1)%points.length].x,p.y-points[(i+1)%points.length].y),0)
  return { id,name,setting,backdrop,road,accent,kind,points,props,length,gateSamples,bridge,portal,
    spill:hazard(spec?.spill,13,55), solid:hazard(spec?.solid,27,30), boost:hazard(spec ? 33 : undefined,-24,29), open:desk || games || !!spec, finishSample:desk || games ? 0 : 13,
    widthAt, locate, heightAt:(sample:number)=>{
      if (games) return checkmateHeight(sample)
      if (!desk) return elevation(spec?.high,sample)
      const point=pose(points,sample)
      return deskSurface(point.x,point.y)?.height ?? 0
    },
    pose:(sample:number,lateral=0)=>pose(points,sample,lateral),
    start:desk ? {x:-99*deskScale,y:-21*deskScale,heading:-Math.PI/2} : games ? pose(points,checkmateStartSample) : spec ? pose(points,12) : {x:690,y:285,heading:0},
    finish:desk || games ? pose(points,0) : spec ? pose(points,13) : {x:712,y:285,heading:0},
    size:desk ? {width:290*deskScale,height:240*deskScale} : games ? {width:2380,height:1650} : spec ? {width:3200,height:2360} : {width:1640,height:1200},
  }
}
export const courses = Object.fromEntries(Object.keys(themes).map(id => [id,course(id as CourseId)])) as Record<CourseId,ReturnType<typeof course>>
export type Course = ReturnType<typeof course>
export function projectedPosition(course:Course,x:number,y:number,height?:number) {
  if (course.id === 'desk') {
    const shift=(height ?? deskSurface(x,y)?.height ?? 0)*Math.tan(Math.PI/2-cameraPitch)*Math.SQRT1_2
    return { x:x-shift,y:y-shift }
  }
  const z = course.open ? course.heightAt(course.locate(x,y).sample) : 0
  return { x:x-z*.4,y:y-z*.4 }
}

export function isPastRoad(course:Course, location:ReturnType<Course['locate']>, extra=0) {
  const { sample,distance } = location
  const portal = course.portal
  if (portal && sample > portal.entrance+1.3 && sample < portal.exit-1.3) return true
  const bridge = course.bridge
  const narrow = bridge && sample >= bridge.from && sample < bridge.to
  return distance > course.widthAt(sample) + (narrow ? 10 : extra)
}

export { nearestRoad, outerWallDistance, wallDistance }
