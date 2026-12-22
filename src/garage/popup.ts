// A button in the game's menu row and the panel it opens. A press elsewhere, or Escape, closes it.
export function popup(toggle: HTMLButtonElement, menu: HTMLElement, opened: () => void) {
  function open(show: boolean) {
    if (menu.hidden === !show) return
    menu.hidden = !show
    toggle.setAttribute('aria-expanded', String(show))
    if (show) opened()
    // Hand the keyboard back to driving: a focused button would answer Enter and Space.
    else (document.activeElement as HTMLElement | null)?.blur()
  }
  toggle.addEventListener('click', () => open(menu.hidden))
  addEventListener('pointerdown', event => {
    if (!menu.contains(event.target as Node) && !toggle.contains(event.target as Node)) open(false)
  })
  addEventListener('keydown', event => { if (event.code === 'Escape') open(false) })
  return open
}
