import { parseDriverName } from './room-protocol.ts'
import { isCarIndex } from './car-bounds.ts'
import { raceSongs } from './songs.ts'
import { initialMix, matchMap, refreshSong, validMix } from './preferences.ts'
import type { Profile, Mix } from './preferences.ts'

export let driver: Profile | undefined
export let mix = initialMix
export let activeModel: number | undefined
// Changing track reloads the page. Keep a car picked since the profile was loaded.
const tabCar = 'rally-tab-car'
export function chooseModel(index: number) {
  activeModel = index
  try { sessionStorage.setItem(tabCar, String(index)) } catch { /* Lasts until the next page. */ }
}
function pickedCar() {
  try {
    const saved = sessionStorage.getItem(tabCar)
    if (saved && /^\d+$/.test(saved) && isCarIndex(Number(saved))) return Number(saved)
  } catch { /* Use the profile's car. */ }
}

const localKey = 'rally-browser-profile'
export let browserOnly = false
let tag: string | undefined
type Notice = { operator?: string; contact?: string; render?: boolean }
let notice: Notice = {}

function browserProfile(): Profile | undefined {
  const stored = JSON.parse(localStorage.getItem(localKey) ?? 'null'), profile = stored && refreshSong(stored)
  const name = parseDriverName(profile?.name), model = profile?.model
  if (name && isCarIndex(model) && validMix(profile)) {
    const { effects, music, song, sound } = profile
    return { name, model, effects, music, song, sound }
  }
}

const storage = 'rally-guest-mix'
function guestMix(): Mix {
  try {
    const stored = JSON.parse(localStorage.getItem(storage) ?? 'null'), saved = stored && refreshSong(stored)
    if (saved && validMix(saved)) return saved
  } catch { /* Private browsing or stale data. */ }
  return initialMix
}

export function forgetPick() {
  try { sessionStorage.removeItem(tabCar) } catch { /* Nothing was kept. */ }
}

async function request(action: string, profile?: Profile, code?: string) {
  const res = await fetch('/api/profile', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, profile, code, tag: action === 'save' || action === 'delete' ? tag : undefined }), signal: AbortSignal.timeout(5000),
  })
  if (res.status === 409) throw new Error('Your profile changed in another tab. Reload before continuing.')
  if (!res.ok) throw new Error(res.status === 401 ? 'Check your sign-in code or sign in again.'
    : res.status === 400 ? 'Enter a display name and check the settings.' : 'Profiles unavailable. Try again later.')
  return await res.json() as { profile?: Profile; code?: string; tag?: string; browser?: boolean; notice?: Notice }
}

export async function restore() {
  try {
    const result = await request('read')
    browserOnly = !!result.browser
    notice = result.notice ?? {}
    tag = result.tag
    driver = browserOnly ? browserProfile() : result.profile ?? undefined
  } catch { /* Keep guest play available. */ }
  activeModel = driver && (pickedCar() ?? driver.model)
  mix = driver ?? guestMix()
}

export function settings(clear: () => void, cars: readonly { name: string }[], current: () => number, update: (mix: Mix) => void,
  shown: (model: number) => void) {
  const element = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
  const panel = element<HTMLDialogElement>('settings')
  const name = element<HTMLInputElement>('profile-name')
  const model = element<HTMLSelectElement>('profile-model')
  const song = element<HTMLSelectElement>('song')
  const sound = element<HTMLSelectElement>('sound')
  const effects = element<HTMLInputElement>('effects')
  const music = element<HTMLInputElement>('music')
  const status = element('profile-status')
  const key = element<HTMLInputElement>('private-key')
  key.onclick = () => key.select()
  const code = element<HTMLInputElement>('login-code')
  const save = element<HTMLButtonElement>('save-profile')
  const remove = element<HTMLButtonElement>('delete-profile')
  const prompt = element('delete-prompt')
  const contact = element('privacy-contact')
  contact.textContent = [notice.operator, notice.contact].filter(Boolean).join(' · ')
  contact.hidden = !contact.textContent
  element('host-privacy').hidden = !notice.render
  element('profile-notice').textContent = (browserOnly
    ? 'Save your nickname, car and audio in this browser only. Clearing site data removes them. Anyone using this browser can use the profile.'
    : 'Registration is optional. We store your nickname, car and audio on the server so you can use them across devices.')
    + ' Drivers in your room see your nickname and car. Avoid using your real name.'
  element('profile-retention').textContent = browserOnly
    ? 'No account is created. You can edit or delete your saved profile here. Other browsers and devices have separate settings.'
    : 'Edit or delete your profile here. We remove profiles after 180 days without loading, signing in or saving. We store hashes of your sign-in code and session tokens. A cookie keeps you signed in for up to 90 days. Clearing cookies or signing out leaves the account intact.'
  if (browserOnly) element('join-settings').textContent = 'Save a profile on this device'
  song.add(new Option(matchMap))
  raceSongs.forEach(track => song.add(new Option(track.name)))
  cars.forEach(car => model.add(new Option(car.name)))
  function preview() {
    mix = { effects: +effects.value, music: +music.value, song: song.value, sound: sound.value as Mix['sound'] }
    element('effects-value').textContent = effects.value + '%'
    element('music-value').textContent = music.value + '%'
    for (const slider of [effects, music]) slider.style.setProperty('--value', slider.value)
    update(mix)
  }
  function fill() {
    name.value = driver?.name ?? ''
    model.selectedIndex = driver?.model ?? current()
    shown(model.selectedIndex)
    song.value = raceSongs.some(s => s.name === mix.song) ? mix.song : matchMap
    sound.value = mix.sound
    effects.value = String(mix.effects)
    music.value = String(mix.music)
    save.querySelector('span')!.textContent = browserOnly ? 'Save profile' : driver ? 'Save defaults' : 'Register profile'
    remove.hidden = !driver
    prompt.hidden = true
    element('login').hidden = browserOnly || !!driver
    element('logout').hidden = browserOnly || !driver
    code.value = ''
    preview()
  }
  for (const field of [effects, music, song, sound]) field.addEventListener('input', preview)
  element('settings-open').onclick = () => {
    clear()
    status.textContent = ''
    element<HTMLDetailsElement>('profile-privacy').open = false
    fill()
    panel.showModal()
  }
  let pending = false
  panel.oncancel = event => { if (pending) event.preventDefault() }
  panel.onclose = () => {
    if (!driver) {
      try { localStorage.setItem(storage, JSON.stringify(mix)) } catch { /* Session only. */ }
    }
    code.value = key.value = ''
    element('registration').hidden = true
  }
  async function submit(action: string) {
    if (pending) return
    pending = true
    const buttons = panel.querySelectorAll('button')
    buttons.forEach(b => b.disabled = true)
    status.textContent = 'Please wait…'
    try {
      const profile = action === 'register' || action === 'save'
        ? { ...mix, name: name.value, model: model.selectedIndex } : undefined
      if (browserOnly) {
        forgetPick()
        if (action === 'delete') {
          localStorage.removeItem(localKey)
          activeModel = undefined
          driver = undefined
          mix = guestMix()
        } else {
          const nickname = parseDriverName(name.value)
          if (!nickname || !profile) throw new Error('Enter a nickname.')
          profile.name = nickname
          localStorage.setItem(localKey, JSON.stringify(profile))
          driver = profile
          activeModel = profile.model
        }
        fill()
        status.textContent = driver ? 'Saved in this browser for your next game.' : 'Browser profile deleted.'
        return
      }
      const result = await request(action, profile, action === 'login' ? code.value.trim() : undefined)
      forgetPick()
      tag = result.tag
      if (!result.profile) activeModel = undefined
      driver = result.profile
      mix = driver ?? guestMix()
      fill()
      if (result.code || !driver) {
        element('registration').hidden = !result.code
        key.value = result.code ?? ''
      }
      status.textContent = driver ? 'Saved. Your name and car apply on your next solo launch or room entry.' : action === 'delete' ? 'Profile deleted. All sessions revoked.' : 'Signed out.'
      if (result.code) {
        key.focus()
        key.select()
        key.scrollIntoView({ block: 'nearest' })
      }
    } catch (err) {
      status.textContent = err instanceof DOMException && browserOnly ? 'Browser storage unavailable. Check site permissions.'
        : err instanceof Error ? err.message : 'Try again later.'
    } finally {
      pending = false
      buttons.forEach(b => b.disabled = false)
    }
  }
  remove.onclick = () => {
    element('delete-impact').textContent = browserOnly
      ? 'Permanently remove your saved profile from this browser?'
      : 'Permanently delete this profile? Your private code will stop working and all devices will be signed out.'
    prompt.hidden = false
    element('keep-profile').focus()
  }
  element('keep-profile').onclick = () => { prompt.hidden = true; remove.focus() }
  element('confirm-delete').onclick = () => void submit('delete')
  save.onclick = () => void submit(driver ? 'save' : 'register')
  element('sign-in').onclick = () => void submit('login')
  element('logout').onclick = () => void submit('logout')
  return panel
}
