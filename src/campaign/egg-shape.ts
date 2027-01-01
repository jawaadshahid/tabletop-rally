// The Kitchen's egg: how big it is, its outline, and where on each car's roof it lies. In units: a car is 38 long and 20 wide. No drawing here.

/** `long` from end to end and `wide` across its fattest part, which is `shift` nearer the blunt end than the pointed one. */
export const eggSize = { long: 23, wide: 17.4, shift: 1.3 }
/** How far out its shell is at `x` along it, from the blunt end at -long / 2 to the pointed one at long / 2. */
export function eggRadius(x: number) {
  const { long, wide, shift } = eggSize
  return Math.abs(x) >= long / 2 ? 0 : wide / 2 * Math.sqrt((long ** 2 - 4 * x ** 2) / (long ** 2 + 8 * shift * x + 4 * shift ** 2))
}

/** Where its middle is along each car (src/garage/cars.ts), and how high the lowest part of it is there: on the crown of the roof, clear of
 *  the lights on the pickup's, and across the cockpit of the open one. Measured from the models, which the tests do again. */
export const roofs: Record<string, [along: number, high: number]> = {
  coupe: [-4, 12], hyper: [-1, 11.4], endurance: [-2, 11.5], wedge: [-3, 11.1], stealth: [-3, 11.4], classic: [-3, 12.2], speedster: [-4, 10.2], fin: [-2, 11.4],
  rally: [-5, 12.5], muscle: [-4, 11.8], truck: [-7, 12.8], dome: [-4, 12.7], widebody: [-5, 12],
}
