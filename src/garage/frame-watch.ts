// Watches how long frames take, so a phone that cannot keep up with the sharper
// picture can be given the lighter one. Judged on the middle frame of each spell:
// one-off hitches (loading, a new car) never count, only a steadily slow picture.
//
// Battery saving (an iPhone's Low Power Mode) holds pages to 30 frames a second however
// little they draw. So the lighter picture is a trial: if it is no faster, the sharp one returns.
const warmUp = 3000, spell = 2000, slowSpells = 2
/** Slower than about 42 frames a second. */
const slowFrame = 24
/** The lighter picture must cut the frame time to this share of what it was. */
const worthwhile = .85
/** Let the change of picture itself go by before judging it. */
const settle = 500
/** A gap this long is a hidden tab or a locked phone, not a slow one. */
const away = 250

/** Call once a frame with the time in milliseconds. Says when to change the picture. */
export function frameWatch() {
  let last: number | undefined, skip = warmUp, slow = 0, total = 0, before = 0, done = false
  let frames: number[] = []
  return (now: number): 'lighter' | 'sharper' | undefined => {
    if (done) return
    const took = last === undefined ? 0 : now - last
    last = now
    if (took <= 0) return
    if (took > away) {
      frames = []
      total = slow = 0
      skip = before ? settle : warmUp
      return
    }
    if (skip > 0) {
      skip -= took
      return
    }
    frames.push(took)
    total += took
    if (total < spell) return
    const middle = frames.sort((a, b) => a - b)[frames.length >> 1]
    frames = []
    total = 0
    if (before) {
      done = true
      return middle > before * worthwhile ? 'sharper' : undefined
    }
    slow = middle > slowFrame ? slow + 1 : 0
    if (slow < slowSpells) return
    before = middle
    skip = settle
    return 'lighter'
  }
}
