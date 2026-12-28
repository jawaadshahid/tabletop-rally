// Where a track's loading time goes on this device, for a link with loadtimes=1. Loaded only then, before anything is drawn.
// The graphics chip works on its own, so the time counted here is the time the game stood still waiting for it.
import { MeshoptDecoder } from 'meshoptimizer/decoder'
import { onLoadingDone } from './loading-screen.ts'
import { onReflections } from './reflections.ts'

const seconds = (ms: number) => (ms / 1000).toFixed(1) + ' s'
const spent = { shaders: 0, slowest: 0, count: 0, uploads: 0, drawing: 0, pictures: 0, shapes: 0, reflections: 0, frozen: 0 }
const gl = WebGL2RenderingContext.prototype as unknown as Record<string, (...args: unknown[]) => unknown>

function timed(name: string, add: (ms: number, args: unknown[]) => void) {
  const original = gl[name]
  gl[name] = function (this: unknown, ...args: unknown[]) {
    const from = performance.now()
    try {
      return original.apply(this, args)
    } finally {
      add(performance.now() - from, args)
    }
  }
}
timed('linkProgram', ms => { spent.count++; spent.shaders += ms })
for (const name of ['compileShader', 'getProgramParameter', 'getShaderParameter']) timed(name, ms => {
  spent.shaders += ms
  spent.slowest = Math.max(spent.slowest, ms)
})
for (const name of ['texImage2D', 'texSubImage2D', 'generateMipmap', 'bufferData']) timed(name, ms => { spent.uploads += ms })
for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'getUniformLocation', 'getActiveUniform']) timed(name, ms => { spent.drawing += ms })

// Pictures are unpacked side by side, so this is from the first starting to the last finishing.
const unpack = window.createImageBitmap.bind(window) as (...args: unknown[]) => Promise<ImageBitmap>
let firstPicture = Infinity
window.createImageBitmap = (async (...args: unknown[]) => {
  firstPicture = Math.min(firstPicture, performance.now())
  const picture = await unpack(...args)
  spent.pictures = performance.now() - firstPicture
  return picture
}) as typeof window.createImageBitmap

/** Waits for the graphics chip to finish what it has been given, and counts how long that took. */
function finishDrawing(context: WebGL2RenderingContext) {
  const from = performance.now(), bound = context.getParameter(context.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null
  context.bindFramebuffer(context.READ_FRAMEBUFFER, null)
  context.readPixels(0, 0, 1, 1, context.RGBA, context.UNSIGNED_BYTE, new Uint8Array(4))
  context.bindFramebuffer(context.READ_FRAMEBUFFER, bound)
  return performance.now() - from
}

// The room's packed shapes (model-decoder.ts), also from the first starting to the last finishing.
const unpackShapes = MeshoptDecoder.decodeGltfBufferAsync
let firstShape = Infinity
MeshoptDecoder.decodeGltfBufferAsync = async (...args) => {
  firstShape = Math.min(firstShape, performance.now())
  const shape = await unpackShapes(...args)
  spent.shapes = performance.now() - firstShape
  return shape
}

onReflections(device => { spent.reflections = finishDrawing((device as unknown as { gl: WebGL2RenderingContext }).gl) })

// Two pictures of the screen far apart mean nothing could move in between.
let last = performance.now(), loading = true
requestAnimationFrame(function tick() {
  const now = performance.now()
  spent.frozen = Math.max(spent.frozen, now - last)
  last = now
  if (loading) requestAnimationFrame(tick)
})

onLoadingDone(() => {
  loading = false
  const ended = performance.now(), frozen = Math.max(spent.frozen, ended - last)
  const files = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).filter(({ name }) => /\.(glb|bin|webp)(\?|$)/.test(name))
  const canvas = document.querySelector<HTMLCanvasElement>('canvas.desk-room-canvas'), context = canvas?.getContext('webgl2')
  const catchUp = context ? finishDrawing(context) : 0
  const panel = document.createElement('pre')
  panel.className = 'load-times'
  panel.textContent = [
    'Loading: ' + (new URL(location.href).searchParams.get('track') ?? ''),
    'Whole wait: ' + seconds(ended),
    'Last file arrived at: ' + seconds(Math.max(0, ...files.map(file => file.responseEnd))),
    'Unpacking shapes: ' + seconds(spent.shapes),
    'Unpacking pictures: ' + seconds(spent.pictures),
    'Reflections: ' + seconds(spent.reflections),
    'Shaders (' + spent.count + '): ' + seconds(spent.shaders) + ', slowest ' + seconds(spent.slowest),
    'Sending pictures and shapes: ' + seconds(spent.uploads),
    'Drawing: ' + seconds(spent.drawing) + ', then ' + seconds(catchUp),
    'Longest freeze: ' + seconds(frozen),
  ].join('\n')
  panel.addEventListener('click', () => panel.remove())
  document.body.append(panel)
})
