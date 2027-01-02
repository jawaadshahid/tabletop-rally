import test from 'node:test'
import assert from 'node:assert/strict'
import { exportSave, importSave, maxSaveBytes } from '../src/local-save.ts'
import { courses } from '../src/courses.ts'
import { layoutOf } from '../src/best-laps.ts'
import { initialMix } from '../src/preferences.ts'

const cars = [{ id: 'coupe' }, { id: 'hyper' }]
const layout = layoutOf(courses.garage)
const profile = { name: 'Pip', model: 1, ...initialMix }
const solo = { track: 'garage', mode: 'laps', opponents: 2, powerUps: false }
const file = { format: 'ledge-gp', version: 1, profile, solo, steering: 'bar', car: 'coupe',
  audio: initialMix, laps: { garage: { seconds: 44, layout } } }

function browser(t) {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map()
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: key => values.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  return values
}

test('browser saves round trip only known preferences and compatible personal records', t => {
  const values = browser(t)
  values.set('rallySession', 'secret')
  values.set('rally-browser-profile', JSON.stringify({ ...profile, tag: 'secret' }))
  values.set('rally-guest-mix', JSON.stringify({ ...initialMix, code: 'secret' }))
  values.set('tabletop-rally:garage-car', 'coupe')
  values.set('tabletop-rally:solo-setup', JSON.stringify(solo))
  values.set('rally-steering', 'bar')
  values.set('rally-best-laps', JSON.stringify({ 'garage/rally': 44, removed: 2 }))
  const text = exportSave(cars)
  assert.deepEqual(JSON.parse(text), file)
  values.clear()
  assert.equal(importSave(text, cars, () => true), true)
  assert.deepEqual(JSON.parse(exportSave(cars)), file)
  assert.equal(values.size, 6)
})

test('cancelling, invalid files and unsupported versions never write preferences', t => {
  const values = browser(t)
  assert.equal(importSave(JSON.stringify(file), cars, () => false), false)
  for (const changes of [{ version: 2 }, { format: 'other' }, { profile: { ...profile, model: 42 } },
    { car: 'unknown' }, { audio: { ...initialMix, effects: 110 } }, { steering: 'invalid' },
    { solo: { ...solo, opponents: -1 } }, { laps: { garage: { seconds: -1, layout } } },
    { laps: { constructor: { seconds: 9, layout } } }]) {
    assert.throws(() => importSave(JSON.stringify({ ...file, ...changes }), cars, () => true))
  }
  for (const bad of ['{', ' '.repeat(maxSaveBytes) + JSON.stringify(file)]) {
    assert.throws(() => importSave(bad, cars, () => true))
  }
  assert.equal(values.size, 0)
})

test('guest imports keep the profile, quicker records and laps from the current road', t => {
  const values = browser(t)
  values.set('rally-browser-profile', JSON.stringify(profile))
  values.set('rally-best-laps', JSON.stringify({ garage: { seconds: 42, layout } }))
  const guest = { ...file, profile: undefined }
  const apply = lap => importSave(JSON.stringify({ ...guest, laps: { garage: lap } }), cars, () => true)
  apply(file.laps.garage)
  apply({ seconds: 11, layout: layout === '00000000' ? '11111111' : '00000000' })
  assert.deepEqual(JSON.parse(exportSave(cars)).laps.garage, { seconds: 42, layout })
  apply({ seconds: 40, layout })
  assert.equal(JSON.parse(exportSave(cars)).laps.garage.seconds, 40)
  assert.deepEqual(JSON.parse(values.get('rally-browser-profile')), profile)
})

test('storage failure restores both existing and absent entries', t => {
  const values = browser(t)
  values.set('rally-browser-profile', 'original')
  const set = localStorage.setItem
  localStorage.setItem = (key, value) => {
    if (key === 'tabletop-rally:solo-setup') throw Error('quota')
    set(key, value)
  }
  assert.throws(() => importSave(JSON.stringify(file), cars, () => true), /quota/)
  assert.deepEqual([...values], [['rally-browser-profile', 'original']])
})

test('campaign stars travel in a save and are added to what this device has, never taken away', t => {
  const values = browser(t)
  values.set('rally-campaign', JSON.stringify({ stars: { 'bedroom/race': 2, 'nursery/boss': 3, 'attic/race': 3 }, lost: { 'bedroom/boss': 2 }, seen: ['opening'], secret: 1 }))
  const text = exportSave(cars), saved = JSON.parse(text)
  assert.deepEqual(saved.campaign, { stars: { 'bedroom/race': 2, 'nursery/boss': 3 }, lost: { 'bedroom/boss': 2 }, seen: ['opening'] })
  // A device that has done better in one event and worse in another keeps the best of both.
  values.clear()
  values.set('rally-campaign', JSON.stringify({ stars: { 'bedroom/race': 3, 'bedroom/boss': 1 }, lost: {}, seen: [] }))
  let asked = ''
  assert.equal(importSave(text, cars, message => { asked = message; return true }), true)
  assert.match(asked, /Campaign stars/)
  assert.deepEqual(JSON.parse(values.get('rally-campaign')), { stars: { 'bedroom/boss': 1, 'bedroom/race': 3, 'nursery/boss': 3 }, lost: {}, seen: ['opening'] })
  // The same file again changes nothing, and a file without a campaign leaves the stars alone.
  assert.throws(() => importSave(text, cars, () => true), /No saved settings/)
  const before = values.get('rally-campaign')
  assert.equal(importSave(JSON.stringify(file), cars, () => true), true)
  assert.equal(values.get('rally-campaign'), before)
  // A save from a device that never opened the campaign has no campaign in it.
  values.clear()
  assert.equal('campaign' in JSON.parse(exportSave(cars)), false)
  assert.throws(() => importSave(JSON.stringify({ ...file, campaign: 'stars' }), cars, () => true))
})
