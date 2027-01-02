import { practiceJitter, practiceRtt } from '../solo-network.ts'
import { section, sectionCount } from './route.ts'

export type LoftPractice = { seed: number; section?: string }

// Both the client and the dev server validate the same signed 32-bit seed and
// known section name. An absent/invalid seed never changes random room play.
export function loftPractice(params: URLSearchParams): LoftPractice | undefined {
  const raw = params.get('seed')
  if (raw === null || !/^-?\d{1,10}$/.test(raw)) return
  const seed = Number(raw)
  if (seed < -2147483648 || seed > 2147483647) return
  const requested = params.get('section')
  const selected = requested && Array.from({length:sectionCount}, (_,i)=>section(seed,i).id).includes(requested as ReturnType<typeof section>['id'])
  return { seed, ...(selected && { section: requested! }) }
}

export function loftPracticeSettings(url: URL, dev: boolean) {
  if (url.searchParams.has('network') || url.searchParams.has('room')) return
  const rtt = practiceRtt(url,dev)
  if (rtt === undefined) return
  return { rtt, jitter: practiceJitter(url,dev), course: loftPractice(url.searchParams), auto:url.searchParams.has('auto') }
}
