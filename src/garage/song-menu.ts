// The music button and the playlist it opens: every song, the one playing, and a switch for the music.
import type { Song } from './music.ts'
import { popup } from './popup.ts'

export function songMenu(songs: readonly Song[], pick: (song: number) => void) {
  const toggle = document.querySelector<HTMLButtonElement>('#music-toggle')!
  const menu = document.querySelector<HTMLElement>('#music-menu')!
  const list = menu.querySelector<HTMLElement>('.song-list')!
  const power = menu.querySelector<HTMLButtonElement>('#music-power')!
  const rows = songs.map(({ name, about }, i) => {
    const row = document.createElement('button'), title = document.createElement('strong'), note = document.createElement('span')
    row.type = 'button'
    title.textContent = name
    note.textContent = about
    row.append(title, note)
    row.addEventListener('click', () => pick(i))
    list.append(row)
    return row
  })
  popup(toggle, menu, () => (rows.find(row => row.ariaPressed === 'true') ?? rows[0]).focus({ preventScroll: true }))
  return {
    /** The switch for the music as a whole. */
    power,
    get open() { return !menu.hidden },
    /** Mark the song that is playing. */
    show(song: number, on: boolean) {
      rows.forEach((row, i) => row.setAttribute('aria-pressed', String(on && i === song)))
      toggle.classList.toggle('off', !on)
      power.textContent = on ? 'Turn music off' : 'Turn music on'
    },
  }
}
