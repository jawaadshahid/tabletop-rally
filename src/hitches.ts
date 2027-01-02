// What holds the picture up on this device, for a link with hitches=1, on the race pages and the campaign's. Loaded only then.
// It lists every picture that came late, when it was, and what the game had just asked of the phone.
const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>
/** What has been asked since the last picture. */
let shaders = 0, sent = 0, pictures = 0, resized = '', sounds = 0
function told(name: string, what: (args: unknown[]) => void) {
  const original = gl[name]
  gl[name] = function (this: unknown, ...args: unknown[]) {
    what(args)
    return original.apply(this, args)
  }
}
told('linkProgram', () => { shaders++ })
// Only a picture that was unpacked from a file or drawn on a canvas: the rest are room to draw in.
for (const name of ['texImage2D', 'texSubImage2D']) told(name, args => {
  const from = args.at(-1) as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number } | null
  if (!from || typeof from !== 'object' || !from.width || !from.height) return
  pictures++
  sent += (from.naturalWidth || from.width) * (from.naturalHeight || from.height) * 4 / 1e6
})
const decode = BaseAudioContext.prototype.decodeAudioData
BaseAudioContext.prototype.decodeAudioData = function (...args: Parameters<typeof decode>) {
  sounds++
  return decode.apply(this, args)
}

const panel = document.createElement('pre'), lines: string[] = [], recent: number[] = []
panel.className = 'hitches'
document.body.append(panel)
const room = () => document.querySelector<HTMLCanvasElement>('canvas.desk-room-canvas')
const clock = () => document.querySelector('#lap-time')?.textContent ?? ''
let last = 0, size = '', late = 0, longest = 0, written = 0, hidden = false
document.addEventListener('visibilitychange', () => { hidden = true })
requestAnimationFrame(function next(now) {
  requestAnimationFrame(next)
  const gap = now - last, canvas = room(), loading = document.querySelector<HTMLElement>('#game-loading')?.hidden === false || document.querySelector<HTMLElement>('#campaign')?.hidden === false
  last = now
  const wide = canvas?.clientWidth ? canvas.width + '×' + canvas.height : ''
  if (wide && size && wide !== size) resized = size + ' → ' + wide
  size = wide || size
  recent.push(gap)
  if (recent.length > 60) recent.shift()
  const usual = [...recent].sort((a, b) => a - b)[recent.length >> 1], why = [
    shaders && shaders + ' shader' + (shaders > 1 ? 's' : ''), pictures && pictures + ' picture' + (pictures > 1 ? 's' : '') + ' ' + sent.toFixed(1) + ' MB', resized, sounds && 'song or sound unpacking'].filter(Boolean).join(', ')
  // While a screen covers the race, and as the page comes back from another app, nobody is waiting for a picture.
  if (loading) lines.length = late = longest = 0
  else if (hidden || !canvas) { /* nothing to tell */ }
  else if (gap > Math.max(50, usual * 1.7)) {
    late++
    longest = Math.max(longest, gap)
    lines.push(clock() + '  ' + Math.round(gap) + ' ms  ' + (why || 'nothing new asked for'))
  } else if (resized) lines.push(clock() + '  no wait  ' + resized)
  hidden = loading      // nor is the first picture after one late
  shaders = sent = pictures = sounds = 0
  resized = ''
  if (now - written < 250) return
  written = now
  panel.hidden = loading || !canvas
  panel.textContent = [Math.round(1000 / usual) + ' a second · ' + size + ' · late ' + late + (late ? ', longest ' + Math.round(longest) + ' ms' : ''), ...lines.slice(-5)].join('\n')
})
export {}
