// Where the Bedroom's hazards are, as the server tells it to everyone in a room. The time and a seed say what nearly all of it is
// doing, the sleeper too (sleeper.ts); only the hamster's ball, the wardrobe's door, the dust, the snake and the dart blaster are up to the drivers.
import type { BedroomClock } from './hazards.ts'

/** The time, the seed, how far the door stands open, how far the ball is off its path and how fast that changes, and a bit for each ball of dust that is gone.
 *  The snake: how far round it is, when it last drew back, and at what. The blaster: where it points, when it last wound up, how far off its mark is, and the way and the distance of each dart since. */
export type BedroomMotion = {
  clock: [time: number, seed: number, door: number, x: number, y: number, vx: number, vy: number, dust: number]
  snake: [nose: number, at: number, x: number, y: number]
  gun: [turn: number, at: number, far: number, ...shots: number[]]
}

const round = (v: number, to = 100) => Math.round(v * to) / to

export function packBedroom({ time, seed, door, ball, dust, snake, gun }: BedroomClock): BedroomMotion {
  return { clock: [round(time, 1000), seed, round(door, 1000), round(ball.x), round(ball.y), round(ball.vx), round(ball.vy), dust.reduce((bits, gone, i) => bits | Number(gone) << i, 0)],
    snake: [round(snake.nose, 10), round(snake.at, 1000), Math.round(snake.x), Math.round(snake.y)], gun: [round(gun.turn, 1000), round(gun.at, 1000), Math.round(gun.far), ...gun.shots.flatMap(s => [round(s.turn, 1000), Math.round(s.far)])] }
}

/** Part of the way from one report to the next. A new race starts its clock again, and that is never run backwards to. */
export function bedroomBetween(from: BedroomMotion, to: BedroomMotion = from, part = 0, balls = 5): BedroomClock {
  const [time, seed, door, x, y, vx, vy, dust] = from.clock, [later, next, doorNext, nx, ny] = to.clock, on = next === seed && later > time ? part : 0, then = on ? to : from
  const mix = (a: number, b: number) => a + (b - a) * on
  // What it has just begun is known from the later report, and has not begun before its own time.
  const [nose, , sx, sy] = from.snake, [noseNext, at, ax, ay] = then.snake, same = from.snake[1] === at, [, gunAt, gunFar, ...shots] = then.gun
  return { time: mix(time, later), seed, door: mix(door, doorNext), ball: { x: mix(x, nx), y: mix(y, ny), vx, vy }, dust: Array.from({ length: balls }, (_, i) => !!(dust >> i & 1)),
    snake: { nose: mix(nose, noseNext), at, x: same ? mix(sx, ax) : ax, y: same ? mix(sy, ay) : ay },
    gun: { turn: mix(from.gun[0], to.gun[0]), at: gunAt, far: gunFar, shots: Array.from({ length: shots.length / 2 }, (_, i) => ({ turn: shots[i * 2], far: shots[i * 2 + 1] })) } }
}
