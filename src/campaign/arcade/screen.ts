// What the games on the Games Room's television have in common. The picture is as wide as the set. A phone held upright shows only a column
// down the middle of it, so whatever matters to a game stays in there.
export const picture = { wide: 880, high: 480 }
export const middle = picture.wide / 2, field = 178

/** `events` are what it is to be heard doing, in the page's own words (Table.moment). */
export type ArcadeGame = {
  kind: 'invaders' | 'racer'; time: number; over?: 'won' | 'lost'; readonly clean: boolean; events: string[]
  step(steer: number, gas: boolean, brake: boolean): void
  /** How a computer driver would play it now. */
  pilot(): { steer: number; gas?: boolean; brake?: boolean }
  hud(): string
  done(): number
}
