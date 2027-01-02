import { span, type Part } from './route.ts'

export type Scenery = {
  construct: Generator<void>
  animate: () => void
  retire: () => Generator<void>
}

type Options = {
  budgetMs?: number
  synchronous?: boolean
  clock?: () => number
}

// Visual jobs never change the simulation window or its hazard state. A reversed
// crossing can replace a Part with the same index, so key jobs by Part identity.
export class SceneryWindow {
  private live = new Map<Part,Scenery>()
  private pending = new Map<Part,Scenery>()
  private retiring: Generator<void>[] = []
  private create: (part:Part)=>Scenery
  private budgetMs: number
  private synchronous: boolean
  private clock: ()=>number
  forced = 0
  arrivals = 0
  forcedRetire = 0
  constructor(create:(part:Part)=>Scenery, options:Options={}) {
    this.create=create
    this.budgetMs=options.budgetMs??2
    this.synchronous=options.synchronous??false
    this.clock=options.clock??(()=>performance.now())
  }

  get busy() { return this.pending.size+this.retiring.length }
  get building() { return this.pending.size }
  get retired() { return this.retiring.length }
  get size() { return this.live.size }
  private finish(job:Generator<void>) {
    while (!job.next().done) { /* visible sections cannot wait */ }
  }

  clear() {
    for(const scene of this.pending.values()) scene.construct.return(undefined)
    for(const scene of this.live.values()) this.finish(scene.retire())
    for(const cleanup of this.retiring) this.finish(cleanup)
    this.retiring.length=0
    this.pending.clear()
    this.live.clear()
    this.arrivals=this.forced=this.forcedRetire=0
  }

  step(active:ReadonlyMap<number,Part>, x:number, halfWidth:number) {
    const initial = !this.live.size
    const deadline=this.clock()+this.budgetMs
    for(const [part,scene] of this.live) {
      if(active.get(part.index)===part) continue
      this.live.delete(part)
      if(this.pending.delete(part)) scene.construct.return(undefined)
      this.retiring.push(scene.retire())
    }
    // Emergency bound for repeated seam reversals, resets and large snapshot
    // seeks. These are deliberately measured rather than hidden.
    while(this.retiring.length>(this.synchronous?0:3)) {
      if(!this.synchronous) this.forcedRetire++
      this.finish(this.retiring.shift()!)
    }
    for(const part of active.values()) {
      if(this.live.has(part)) continue
      const scene=this.create(part)
      this.live.set(part,scene)
      this.pending.set(part,scene)
      if(!initial) this.arrivals++
    }
    const distance=(part:Part)=>Math.abs(part.start+span/2-x)-span/2
    const jobs=[...this.pending].sort(([a],[b])=>distance(a)-distance(b))
    // Complete anything about to be seen before the render, regardless of budget.
    for(const [part,scene] of jobs) {
      if(!initial && !this.synchronous && distance(part)>halfWidth+100) continue
      if(!initial && !this.synchronous) this.forced++
      this.finish(scene.construct)
      this.pending.delete(part)
    }
    // Alternate one retirement batch with up to three construction batches.
    // The time limit is soft: a single clone/destroy cannot be interrupted.
    // Always allow one batch to avoid starvation on slow devices.
    let batches=0
    const canStep=()=>batches===0 || (batches<4 && this.clock()<deadline)
    if(this.retiring.length && canStep()) {
      batches++
      if(this.retiring[0].next().done) this.retiring.shift()
    }
    for(const [part,scene] of jobs) {
      if(!this.pending.has(part)) continue
      while(canStep()) {
        batches++
        if(scene.construct.next().done) {
          this.pending.delete(part)
          break
        }
      }
      if(!canStep()) break
    }
    for(const [part,scene] of this.live) {
      if(!this.pending.has(part)) scene.animate()
    }
  }
}
