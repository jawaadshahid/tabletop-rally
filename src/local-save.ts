import { isCarIndex } from './car-bounds.ts'
import { courses, isCourseId } from './courses.ts'
import { layoutOf, savedBestLaps } from './best-laps.ts'
import type { BestLaps } from './best-laps.ts'
import { refreshSong, validMix } from './preferences.ts'
import type { Mix, Profile } from './preferences.ts'
import { parseDriverName } from './room-protocol.ts'
import { mergeProgress, readProgress } from './campaign/house.ts'
import type { Progress } from './campaign/house.ts'
import { isOpponents } from './solo-setup.ts'
import type { SoloSetup } from './solo-setup.ts'

// Only durable game choices. Never enumerate storage or copy account or room credentials.
const keys = {
  profile: 'rally-browser-profile', audio: 'rally-guest-mix', car: 'tabletop-rally:garage-car',
  steering: 'rally-steering', solo: 'tabletop-rally:solo-setup', laps: 'rally-best-laps', campaign: 'rally-campaign',
}
type Cars = readonly { id: string }[]
type Save = {
  format: 'ledge-gp', version: 1, profile?: Profile, audio?: Mix, solo?: SoloSetup,
  car?: string, steering?: 'bar' | 'stick', laps: BestLaps, campaign?: Progress
}
const some = (progress: Progress) => Object.keys(progress.stars).length + Object.keys(progress.lost).length + progress.seen.length > 0
export const maxSaveBytes = 64 * 1024

function check(condition: unknown): asserts condition {
  if (!condition) throw Error('Choose a valid Ledge GP save file.')
}

function record(value: unknown): asserts value is Record<string, unknown> {
  check(value && typeof value === 'object' && !Array.isArray(value))
}

function audio(value: unknown): Mix {
  record(value)
  const mix = refreshSong(value)
  check(validMix(mix))
  const { effects, music, song, sound } = mix
  return { effects, music, song, sound }
}

// Project onto known fields on the way out as well as in.
function validate(value: unknown, cars: Cars): Save {
  record(value)
  check(value.format === 'ledge-gp' && value.version === 1)
  const save: Save = { format: 'ledge-gp', version: 1, laps: {} }
  const { profile, car, steering, solo, laps, campaign } = value
  if (profile !== undefined) {
    record(profile)
    const name = parseDriverName(profile.name)
    check(name && name === profile.name && isCarIndex(profile.model) && cars[profile.model])
    save.profile = { name, model: profile.model, ...audio(profile) }
  }
  if (value.audio !== undefined) save.audio = audio(value.audio)
  if (car !== undefined) {
    check(typeof car === 'string' && cars.some(item => item.id === car))
    save.car = car
  }
  if (steering !== undefined) {
    check(steering === 'bar' || steering === 'stick')
    save.steering = steering
  }
  if (solo !== undefined) {
    record(solo)
    const { track, opponents, mode, powerUps } = solo
    check((track === undefined || isCourseId(track)) && isOpponents(opponents)
      && (mode === 'laps' || mode === 'elimination') && typeof powerUps === 'boolean')
    save.solo = { track, opponents, mode, powerUps }
  }
  if (campaign !== undefined) {
    // The campaign's stars and the strips seen: only what it knows by name is kept.
    record(campaign)
    const progress = readProgress(JSON.stringify(campaign))
    if (some(progress)) save.campaign = progress
  }
  record(laps)
  for (const [id, lap] of Object.entries(laps)) {
    record(lap)
    const { seconds, layout } = lap
    check(isCourseId(id) && typeof seconds === 'number' && Number.isFinite(seconds) && seconds > 0
      && typeof layout === 'string' && /^[a-f0-9]{8}$/.test(layout))
    save.laps[id] = { seconds, layout }
  }
  return save
}

export function exportSave(cars: Cars): string {
  const read = (key: string) => {
    const raw = localStorage.getItem(key)
    return raw === null ? undefined : JSON.parse(raw)
  }
  const laps: BestLaps = {}
  for (const [id, lap] of Object.entries(savedBestLaps())) {
    if (!isCourseId(id)) continue
    const layout = layoutOf(courses[id])
    if (lap.layout === undefined || lap.layout === layout) laps[id] = { seconds: lap.seconds, layout }
  }
  const save = validate({
    format: 'ledge-gp', version: 1, laps, profile: read(keys.profile), audio: read(keys.audio),
    car: localStorage.getItem(keys.car) ?? undefined, steering: localStorage.getItem(keys.steering) ?? undefined,
    solo: read(keys.solo), campaign: read(keys.campaign),
  }, cars)
  return JSON.stringify(save, null, 2)
}

export function importSave(text: string, cars: Cars, approve: (message: string) => boolean) {
  check(text.length <= maxSaveBytes)
  const save = validate(JSON.parse(text), cars)
  const changes = new Map<string, string>()
  for (const field of ['profile', 'audio', 'solo', 'steering', 'car'] as const) {
    const item = save[field]
    if (item !== undefined) changes.set(keys[field], typeof item === 'string' ? item : JSON.stringify(item))
  }
  const laps = savedBestLaps()
  let improved = 0
  for (const [id, lap] of Object.entries(save.laps)) {
    if (!isCourseId(id) || lap.layout !== layoutOf(courses[id])) continue
    const kept = laps[id]
    if (kept && (kept.layout === undefined || kept.layout === lap.layout) && kept.seconds <= lap.seconds) continue
    laps[id] = lap
    improved++
  }
  if (improved) changes.set(keys.laps, JSON.stringify(laps))
  // The campaign keeps the most stars from either: nothing won here is lost to a file with less.
  let story = false
  if (save.campaign) {
    const here = readProgress(localStorage.getItem(keys.campaign)), both = JSON.stringify(mergeProgress(here, save.campaign))
    if (both !== JSON.stringify(mergeProgress(here, here))) { changes.set(keys.campaign, both); story = true }
  }
  if (!changes.size) throw Error('No saved settings or faster laps for these tracks.')
  const who = save.profile ? 'Replace the saved profile with “' + save.profile.name + '”.' : 'Keep the current profile.'
  if (!approve(who + ' Replace included preferences and keep the fastest laps on matching tracks. '
    + improved + ' lap records will change.' + (story ? ' Campaign stars from the file will be added to this device’s.' : '') + ' Unsaved edits will be lost. Import and reload?')) return false

  const before = new Map([...changes.keys()].map(key => [key, localStorage.getItem(key)] as const))
  const written: string[] = []
  try {
    for (const [key, value] of changes) {
      localStorage.setItem(key, value)
      written.push(key)
    }
  } catch (error) {
    for (const key of written.reverse()) {
      const previous = before.get(key)
      if (previous == null) localStorage.removeItem(key)
      else localStorage.setItem(key, previous)
    }
    throw error
  }
  return true
}

export function setupLocalSave(cars: Cars, forgetPick: () => void) {
  const panel = document.querySelector<HTMLDialogElement>('#settings')!
  const section = document.querySelector<HTMLDetailsElement>('#local-save')!
  const status = document.getElementById('profile-status')!
  const picker = document.querySelector<HTMLInputElement>('#save-file')!
  section.hidden = false
  panel.addEventListener('close', () => { section.open = false })
  document.getElementById('export-save')!.onclick = () => {
    try {
      const file = new Blob([exportSave(cars)], { type: 'application/json' })
      const link = document.createElement('a')
      link.download = 'ledge-gp-' + new Date().toISOString().slice(0, 10) + '.json'
      link.href = URL.createObjectURL(file)
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 60000)
      status.textContent = 'Save download started. Keep the file private.'
    } catch {
      status.textContent = 'Could not read your save. Check site storage permissions.'
    }
  }
  document.getElementById('import-save')!.onclick = () => picker.click()
  picker.onchange = async () => {
    const file = picker.files?.[0]
    picker.value = ''
    if (!file) return
    if (file.size > maxSaveBytes) {
      status.textContent = 'Choose a Ledge GP save smaller than 64 KB.'
      return
    }
    try {
      const text = await file.text()
      if (!panel.open || !section.open) return
      if (!importSave(text, cars, message => window.confirm(message))) {
        status.textContent = 'Import cancelled.'
        return
      }
      forgetPick()
      location.reload()
    } catch (error) {
      status.textContent = error instanceof DOMException ? 'Import failed. Check file access and browser storage.'
        : error instanceof SyntaxError ? 'Choose a valid Ledge GP save file.'
        : error instanceof Error ? error.message : 'Could not import this save.'
    }
  }
}
