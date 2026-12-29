// Solo drive: the fastest lap ever driven on each track, kept in this browser so that it is still there on the next visit. Every car
// handles alike, so a track has one time whatever was driven. A time is only ever replaced by a quicker one. It is dropped when
// the track's road is changed, since a lap of another road is no measure of this one, and when the driver resets their laps.
const stored = 'rally-best-laps'
/** By track. `layout` names the road the lap was driven on: see `layoutOf`. A time kept before layouts were noted has none yet. */
export type BestLaps = Record<string, { seconds: number; layout?: string }>

const counts = (seconds: unknown): seconds is number => typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0

/** A short name for a road: the same for the same road, and another once a point of it, its height there, a checkpoint or the line
 *  is moved. Scenery, hazards and the width of the road do not come into it. */
export function layoutOf({ points, gateSamples, finishSample, heightAt }: { points: readonly { x: number; y: number }[]; gateSamples: readonly number[];
  finishSample: number; heightAt?: (sample: number) => number }) {
  // FNV-1a over every number, to a hundredth of a unit.
  let hash = 0x811c9dc5
  const add = (value: number) => {
    for (const digit of Math.round(value * 100) + ',') hash = Math.imul(hash ^ digit.charCodeAt(0), 0x01000193)
  }
  for (const [sample, { x, y }] of points.entries()) { add(x); add(y); add(heightAt?.(sample) ?? 0) }
  for (const sample of [...gateSamples, finishSample]) add(sample)
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function savedBestLaps(): BestLaps {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(stored) ?? '{}')
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
    const laps: BestLaps = {}
    // Whatever else is found under this name is left out, not trusted.
    for (const [name, kept] of Object.entries(saved)) {
      // The first version kept a time for each car, as `kitchen/rally: 48.2`. The quickest of a track's is the track's.
      const lap = counts(kept) ? { seconds: kept } : kept && typeof kept === 'object' && counts(kept.seconds) &&
        (kept.layout === undefined || typeof kept.layout === 'string') ? { seconds: kept.seconds as number, layout: kept.layout as string | undefined } : undefined
      const track = name.split('/')[0], before = laps[track]
      if (lap && (!before || lap.seconds < before.seconds)) laps[track] = { ...lap, layout: lap.layout ?? before?.layout }
    }
    return laps
  } catch {
    return {} // Private browsing, or something else kept under this name.
  }
}

function keep(laps: BestLaps) {
  try {
    localStorage.setItem(stored, JSON.stringify(laps))
  } catch { /* Lasts until the page is left. */ }
}

/** `laps` and `save` are this browser's unless given. */
export function bestLaps(laps = savedBestLaps(), save = keep) {
  /** The fastest lap of this track as it is laid out now, if one has been driven. A time set on another layout is dropped here. */
  function best(track: string, layout: string): number | undefined {
    const kept = laps[track]
    if (!kept) return
    if (kept.layout === layout) return kept.seconds
    // A time from before layouts were noted is taken to be this road's. One from a different road goes.
    if (kept.layout === undefined) kept.layout = layout
    else delete laps[track]
    save(laps)
    return laps[track]?.seconds
  }
  return {
    best,
    /** A lap that counted. `beaten` is the time it took the place of, when there was one and this lap was quicker. */
    lap(track: string, layout: string, seconds: number): { beaten?: number } {
      const before = best(track, layout)
      if (!counts(seconds) || before !== undefined && seconds >= before) return {}
      laps[track] = { seconds, layout }
      save(laps)
      return { beaten: before }
    },
    /** Has any track a time? */
    get any() { return Object.keys(laps).length > 0 },
    /** The driver wants to start again: every track's time goes. */
    reset() {
      for (const track of Object.keys(laps)) delete laps[track]
      save(laps)
    },
  }
}

/** One solo drive's watch on the lap counter. `layout` is the track's road as it is now; `laps` are this browser's unless given. */
export function lapWatch(track: string, layout: string, laps = bestLaps()) {
  let counted = 0
  let fresh: number | undefined // the lap time that has just beaten the best before it
  return {
    /** After each picture of the drive: the laps counted so far, and the time of the last one. `last` is undefined until a whole lap
     *  has been timed: the roll from the grid over the line is counted but not timed. Returns the best to show for this track, and
     *  whether `last` has just beaten the best that stood before it. */
    step(done: number, last: number | undefined) {
      if (done !== counted) {
        if (done > counted && last !== undefined) fresh = laps.lap(track, layout, last).beaten === undefined ? undefined : last
        counted = done
      }
      return { best: laps.best(track, layout), beaten: last !== undefined && last === fresh }
    },
  }
}
