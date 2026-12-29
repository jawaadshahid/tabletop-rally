// The game's music: its names, and where each recording repeats. Nothing here needs a browser, so the server reads it too.

export type Song = {
  name: string
  /** The recording, in src/assets/music. */
  file: string
  /** Seconds: once it reaches `to` it goes back to `from`. The recording runs on past `to`, into its own repeat. */
  from: number
  to: number
}

/** What players pick from in Settings: one for each track, to race to. */
export const raceSongs: readonly Song[] = [
  { name: 'Gearbox Windup', file: 'nursery', from: 0, to: 160 * 60 / 110 },
  { name: 'Micro Turbo Cup', file: 'garden', from: 0, to: 89.6 },
  { name: 'Wake the House', file: 'bedroom', from: 0, to: 144 * 60 / 100.49 },
  { name: 'Redline Clatter', file: 'garage', from: 0, to: 196 * 60 / 130 },
  { name: 'Dinner Rush', file: 'kitchen', from: 0, to: 84.48 },
  { name: 'Living Room Grand Prix', file: 'living', from: 0, to: 88 },
  { name: 'Bathtub Grand Prix', file: 'bathroom', from: 0, to: 152 * 60 / 105 },
  { name: 'Cue Ball Grand Prix', file: 'games', from: 0, to: 78 },
  { name: 'Desktop Derby', file: 'study', from: 0, to: 90 },
]

/** What plays away from the road. Players cannot pick these. */
export const menuSongs = {
  menu: { name: 'Tiny Racers Grand Prix', file: 'main-theme', from: 0, to: 56 },
  lobby: { name: 'Tiny Wheels Showroom', file: 'showroom', from: 0, to: 86.4 },
  // The fanfare plays once.
  results: { name: 'Tiny Podium Triumph', file: 'results', from: 16.5, to: 88.5 },
  // For the winner alone, in place of the one above. Its opening bar plays once.
  win: { name: 'Podium Parade', file: 'winner', from: 240 / 138, to: 49 * 240 / 138 },
} as const satisfies Record<string, Song>

export const allSongs: readonly Song[] = [...raceSongs, ...Object.values(menuSongs)]
