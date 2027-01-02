// Watches how long frames take, so a phone that cannot keep up with the sharper
// picture can be given the lighter one. Judged on the middle frame of each spell:
// one-off hitches (loading, a new car) never count, only a steadily slow picture.
//
// Battery saving (an iPhone's Low Power Mode) holds pages to 30 frames a second however
// little they draw. So the lighter picture is a trial: if it is no faster, the sharp one returns
// and the watch goes on. It tries again only once things are worse than they were at that trial,
// and waits longer after each one that did not help, so the picture never flips back and forth.
const warmUp = 3000, spell = 2000, slowSpells = 2
/** Few frames can fill a spell on a very slow phone, or with one long gap: too few to judge by. */
const fewest = 5
/** Slower than about 42 frames a second. */
const slowFrame = 24
/** For a phone held to 30 frames a second: slower than about 22. */
const slowSaving = 45
/** The lighter picture must cut the frame time to this share of what it was. */
const worthwhile = .85
/** Let the change of picture itself go by before judging it. */
const settle = 500
/** The rest after a trial that did not help. Doubles each time. */
const firstRest = 20000

/**
 * Call once a frame with the time in milliseconds. Says when to change the picture. `returned` marks the first frame
 * since the page was hidden: how long that one took says nothing about the phone. `saving` says whether the phone was already held to
 * 30 frames a second before there was anything to draw: then 30 a second is not slow, and only a picture slower than that is.
 */
export function frameWatch(saving: () => boolean = () => false) {
  let last: number | undefined, skip = warmUp, slow = 0, total = 0, trial = 0, done = false
  let rest = firstRest, restUntil = 0, noHelpAt = 0
  let frames: number[] = []
  return (now: number, returned = false): 'lighter' | 'sharper' | undefined => {
    if (done) return
    const took = last === undefined ? 0 : now - last
    last = now
    if (returned) {
      frames = []
      total = slow = 0
      skip = trial ? settle : warmUp
      return
    }
    if (took <= 0) return
    if (skip > 0) {
      skip -= took
      return
    }
    frames.push(took)
    total += took
    if (total < spell || frames.length < fewest) return
    const middle = frames.sort((a, b) => a - b)[frames.length >> 1]
    frames = []
    total = 0
    if (trial) {
      if (middle <= trial * worthwhile) {
        done = true
        return
      }
      noHelpAt = trial
      trial = slow = 0
      restUntil = now + rest
      rest *= 2
      skip = settle
      return 'sharper'
    }
    // Quick again since the last trial: a slow spell after this is a new one.
    if (middle <= slowFrame) noHelpAt = 0
    slow = middle > (saving() ? slowSaving : slowFrame) && middle * worthwhile > noHelpAt ? slow + 1 : 0
    if (slow < slowSpells || now < restUntil) return
    trial = middle
    slow = 0
    skip = settle
    return 'lighter'
  }
}
