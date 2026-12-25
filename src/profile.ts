import { songs } from './garage/music.ts'
import { initialMix, validMix } from './preferences.ts'
import type { Profile, Mix } from './preferences.ts'

export let driver: Profile | undefined
export let mix = initialMix
export let activeModel: number | undefined
export function chooseModel(index: number) { activeModel = index }

const storage = 'rally-guest-mix'
function guestMix(): Mix {
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? 'null')
    if (saved && validMix(saved)) return saved
  } catch { /* Private browsing or stale data. */ }
  return initialMix
}

async function request(action: string, profile?: Profile, code?: string) {
  const res = await fetch('/api/profile', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, profile, code }), signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(res.status === 401 ? 'Check your sign-in code or sign in again.'
    : res.status === 400 ? 'Enter a display name and check the settings.' : 'Profiles unavailable. Try again later.')
  return await res.json() as { profile?: Profile; code?: string }
}

export async function restore() {
  try { driver = (await request('read')).profile ?? undefined } catch { /* Keep guest play available. */ }
  activeModel = driver?.model
  mix = driver ?? guestMix()
}

export function settings(clear: () => void, cars: readonly { name: string }[], current: () => number, update: (mix: Mix) => void) {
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
  songs.forEach(track => song.add(new Option(track.name)))
  cars.forEach(car => model.add(new Option(car.name)))
  function preview() {
    mix = { effects: +effects.value, music: +music.value, song: song.value, sound: sound.value as Mix['sound'] }
    element('effects-value').textContent = effects.value + '%'
    element('music-value').textContent = music.value + '%'
    update(mix)
  }
  function fill() {
    name.value = driver?.name ?? ''
    model.selectedIndex = driver?.model ?? current()
    song.value = songs.some(s => s.name === mix.song) ? mix.song : songs[0].name
    sound.value = mix.sound
    effects.value = String(mix.effects)
    music.value = String(mix.music)
    save.textContent = driver ? 'Save defaults' : 'Register profile'
    element('login').hidden = !!driver
    element('logout').hidden = !driver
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
      const result = await request(action, profile, action === 'login' ? code.value.trim() : undefined)
      driver = result.profile
      mix = driver ?? guestMix()
      fill()
      if (result.code || !driver) {
        element('registration').hidden = !result.code
        key.value = result.code ?? ''
      }
      status.textContent = driver ? 'Saved. Your name and car apply on your next solo launch or room entry.' : 'Signed out.'
      if (result.code) {
        key.focus()
        key.select()
        key.scrollIntoView({ block: 'nearest' })
      }
    } catch (err) {
      status.textContent = err instanceof Error ? err.message : 'Try again later.'
    } finally {
      pending = false
      buttons.forEach(b => b.disabled = false)
    }
  }
  save.onclick = () => void submit(driver ? 'save' : 'register')
  element('sign-in').onclick = () => void submit('login')
  element('logout').onclick = () => void submit('logout')
  return panel
}
