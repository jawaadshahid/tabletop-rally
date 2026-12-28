// Gets a page's sound going and brings it back. Browsers keep a page silent until the driver has touched it, and a touch on a
// phone counts when the finger lifts. A phone also takes the sound away while another app is in front.

/** Something that makes sound, and can be thrown away for a new one. */
type Playing = { ctx: AudioContext; close: () => void }

/** iPhones and iPads, in any browser: after a break, theirs can say that it is running and be silent. */
const doubtful = () => navigator.vendor.startsWith('Apple') && navigator.maxTouchPoints > 0
const touches = ['pointerdown', 'pointerup', 'click', 'touchend', 'keydown']
// Milliseconds for the clock to move: before asking for a touch, and, longer, before giving up on what a touch has started.
const soon = 400, late = 1500

export function soundKeeper<Sound extends Playing>(make: () => Sound) {
  let sound: Sound | undefined
  let broken = false                  // to be made again at the next touch

  const resume = () => { if (sound && sound.ctx.state !== 'running') void sound.ctx.resume().catch(() => {}) }

  /** Is the sound really going? Its clock has to move, whatever it says of itself. */
  async function playing(patience: number) {
    if (!window.AudioContext) return true                             // there is none to wait for
    if (!sound || broken) return false
    const { ctx } = sound, before = ctx.currentTime, until = performance.now() + patience
    while (performance.now() < until) {
      await new Promise(done => setTimeout(done, 40))
      if (ctx.state === 'running' && ctx.currentTime > before) return true
    }
    return false
  }

  /** `touched`: the browser counts this as the driver's doing, so sound may start. */
  function wake(touched: boolean) {
    if (!window.AudioContext || document.hidden) return
    try {
      if (touched && broken) {
        const old = sound
        sound = undefined
        broken = false
        old?.close()
      }
      sound ??= make()
      resume()
    } catch { return /* Driving remains available without Web Audio. */ }
    if (!touched) return
    const tried = sound
    void playing(late).then(works => { if (!works && sound === tried && !document.hidden) broken = true })
  }

  for (const event of touches) window.addEventListener(event, () => {
    wake(navigator.userActivation?.isActive ?? event !== 'pointerdown')
  }, { capture: true, passive: true })
  document.addEventListener('visibilitychange', () => {
    if (!sound) return
    if (document.hidden) void sound.ctx.suspend().catch(() => {})
    else {
      broken ||= doubtful()
      resume()
    }
  })

  return {
    get current() { return sound },
    /** Starts the sound without a touch if the browser allows it, and says whether it is going. */
    ready() {
      wake(false)
      return playing(soon)
    },
  }
}
