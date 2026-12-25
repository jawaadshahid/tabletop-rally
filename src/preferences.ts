export type Mix = { effects: number; music: number; song: 'sprint' | 'cruise'; sound: 'full' | 'hazards' }
export type Profile = Mix & { name: string; model: number }
export const initialMix: Mix = { effects: 60, music: 0, song: 'sprint', sound: 'full' }

export function validMix(m: Partial<Mix>): m is Mix {
  const volume = (n: unknown) => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= 100
  return volume(m.effects) && volume(m.music) && (m.song === 'sprint' || m.song === 'cruise')
    && (m.sound === 'full' || m.sound === 'hazards')
}

export function levels(m: Mix, voice: boolean) {
  return { effects: m.effects / 100 * (voice ? .08 : 1), music: voice ? 0 : m.music / 100 }
}
