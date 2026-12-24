// The picture on the gaming monitor: a racing game paused at dusk. It is painted once, when the page opens.
import type { Application } from 'playcanvas'
import { litPicture } from './laptop.ts'

const wide = 640, tall = 336

function paint(paper: CanvasRenderingContext2D) {
  const fill = (style: string | CanvasGradient, ...points: number[][]) => {
    paper.fillStyle = style
    paper.beginPath()
    for (const [x, y] of points) paper.lineTo(x, y)
    paper.fill()
  }
  const block = (style: string | CanvasGradient, x: number, y: number, w: number, h: number) => fill(style, [x, y], [x + w, y], [x + w, y + h], [x, y + h])
  const fade = (y0: number, y1: number, ...colours: string[]) => {
    const gradient = paper.createLinearGradient(0, y0, 0, y1)
    colours.forEach((colour, i) => gradient.addColorStop(i / (colours.length - 1), colour))
    return gradient
  }
  const horizon = 168
  block(fade(0, horizon, '#1c2747', '#5a4a72', '#c9705a', '#f3b36b'), 0, 0, wide, horizon)
  const sun = paper.createRadialGradient(410, 150, 4, 410, 150, 120)
  sun.addColorStop(0, '#fff1c4')
  sun.addColorStop(.16, '#ffdc94')
  sun.addColorStop(.2, 'rgba(255,190,110,.5)')
  sun.addColorStop(1, 'rgba(255,170,100,0)')
  block(sun, 0, 0, wide, horizon)
  // Two ranges of hills, then the ground and the road running to the horizon.
  const range = (colour: string, base: number, high: number, pace: number) => fill(colour, [0, horizon + 2],
    ...Array.from({ length: 65 }, (_, i) => [i * 10, base - high * Math.abs(Math.sin(i * pace) * .6 + Math.sin(i * pace * 2.3 + 1) * .4)]), [wide, horizon + 2])
  range('#6d4f6b', 160, 58, .13)
  range('#3c3550', 168, 34, .21)
  block(fade(horizon, tall, '#4b4a3c', '#262a22'), 0, horizon, wide, tall - horizon)
  const road = (y: number, side: number) => { const near = (y - horizon) / (tall - horizon); return [350 - 40 * near + side * (5 + 330 * near) + 46 * Math.sin((1 - near) * 2.4) * (1 - near), y] }
  const strip = (colour: string, y0: number, y1: number, a: number, b: number) => fill(colour, road(y0, a), road(y0, b), road(y1, b), road(y1, a))
  for (let k = 0; k < 40; k++) {
    const [y0, y1] = [k, k + 1].map(n => horizon + (tall - horizon) * (n / 40) ** 1.7)
    strip(k % 2 ? '#d9d4cc' : '#a63a2e', y0, y1 + 1, -1.08, 1.08)
    strip(k % 2 ? '#3b3b42' : '#37373e', y0, y1 + 1, -1, 1)
    if (k % 4 < 2) strip('#d8d3c4', y0, y1 + 1, -.02, .02)
  }
  // The player's car from behind.
  const car = (x: number, y: number, s: number, body: string) => {
    const at = (...points: number[][]) => points.map(([a, b]) => [x + a * s, y + b * s])
    fill('rgba(0,0,0,.45)', ...at([-62, 0], [62, 0], [54, 9], [-54, 9]))
    fill('#101114', ...at([-54, -16], [-34, -16], [-34, 4], [-54, 4]))
    fill('#101114', ...at([34, -16], [54, -16], [54, 4], [34, 4]))
    fill(body, ...at([-56, -34], [-40, -42], [40, -42], [56, -34], [56, -8], [-56, -8]))
    fill('#15171d', ...at([-38, -42], [-27, -64], [27, -64], [38, -42]))
    fill(body, ...at([-27, -64], [-22, -69], [22, -69], [27, -64]))
    fill('#1b1c21', ...at([-50, -14], [50, -14], [46, -4], [-46, -4]))
    for (const side of [-1, 1]) fill('#ff4a3a', ...at([side * 52, -32], [side * 30, -32], [side * 30, -25], [side * 52, -25]))
    fill('#f2efe6', ...at([-13, -27], [13, -27], [13, -18], [-13, -18]))
  }
  car(388, 200, .22, '#d6d9de')
  car(300, 306, 1, '#2f6f9f')
  // What a racing game writes over the top.
  const write = (text: string, x: number, y: number, size: number, colour = '#ffffff', align: CanvasTextAlign = 'left') => {
    paper.font = `italic 800 ${size}px system-ui, sans-serif`
    paper.textAlign = align
    paper.fillStyle = colour
    paper.fillText(text, x, y)
  }
  write('2', 22, 58, 48)
  write('/8', 52, 58, 24, '#cfd3dc')
  write('COAST ROAD', wide - 20, 36, 22, '#ffffff', 'right')
  write('Stage 3', wide - 20, 62, 20, '#ffd27a', 'right')
  write('184', wide - 58, tall - 24, 44, '#ffffff', 'right')
  write('km/h', wide - 16, tall - 24, 16, '#cfd3dc', 'right')
  for (let i = 0; i < 16; i++) block(i < 11 ? '#ffffff' : i < 13 ? '#ff5a48' : 'rgba(255,255,255,.25)', wide - 152 + i * 8.4, tall - 16, 6, 6)
}

/** The picture fills from x0 to x1 and z0 to z1, facing the player at y. */
export function monitorPicture(app: Application, metres: number, { x0, x1, y, z0, z1 }: { x0: number; x1: number; y: number; z0: number; z1: number }) {
  const canvas = document.createElement('canvas')
  canvas.width = wide
  canvas.height = tall
  paint(canvas.getContext('2d')!)
  const corner = (x: number, z: number) => [x * metres, z * metres, y * metres]
  const picture = litPicture(app, 'Monitor picture', canvas, [corner(x0, z0), corner(x1, z0), corner(x1, z1), corner(x0, z1)], [0, 0, 1])
  picture.refresh()
  return picture.node
}
