// Solo drive: the fastest lap ever driven on each track in each car, kept in this browser so that it is still there on the next visit.
// A time is only ever replaced by a quicker one.
const stored = 'rally-best-laps'
/** Seconds, by track and car: `kitchen/rally`. */
export type BestLaps = Record<string, number>

const counts = (seconds: unknown): seconds is number => typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0

export function savedBestLaps(): BestLaps {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(stored) ?? '{}')
    // Whatever else is found under this name is left out, not trusted.
    if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return {}
    return Object.fromEntries(Object.entries(saved).filter(([, seconds]) => counts(seconds)))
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
  const name = (track: string, car: string) => track + '/' + car
  return {
    /** The fastest lap on this track in this car, if one has been driven. */
    best: (track: string, car: string): number | undefined => laps[name(track, car)],
    /** A lap that counted. `beaten` is the time it took the place of, when there was one and this lap was quicker. */
    lap(track: string, car: string, seconds: number): { beaten?: number } {
      const before = laps[name(track, car)]
      if (!counts(seconds) || before !== undefined && seconds >= before) return {}
      laps[name(track, car)] = seconds
      save(laps)
      return { beaten: before }
    },
  }
}

/** One solo drive's watch on the lap counter. `car` is the one on the track; `laps` are this browser's unless given. */
export function lapWatch(track: string, car: string, laps = bestLaps()) {
  let counted = 0, changed = false
  let fresh: number | undefined // the lap time that has just beaten the best before it
  return {
    /** The driver has swapped cars. A lap begun in one car and finished in another is neither car's. */
    setCar(next: string) {
      if (next === car) return
      car = next
      changed = true
    },
    /** After each picture of the drive: the laps counted so far, and the time of the last one. `last` is undefined until a whole lap
     *  has been timed: the roll from the grid over the line is counted but not timed. Returns the best to show for this track and car,
     *  and whether `last` has just beaten the best that stood before it. */
    step(done: number, last: number | undefined) {
      if (done !== counted) {
        if (done > counted && last !== undefined && !changed) fresh = laps.lap(track, car, last).beaten === undefined ? undefined : last
        counted = done
        changed = false
      }
      return { best: laps.best(track, car), beaten: last !== undefined && last === fresh }
    },
  }
}
