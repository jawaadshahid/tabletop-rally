// The Supermarket's shopping list: what is on it, in the order it is fetched, as it stands in the shop (pickup-view.ts builds each out of
// these plain shapes) and as it is drawn on the list in the corner of the screen. No drawing here but the list's own svg.

/** One plain shape of a thing: where its middle is, how big it is along, up and across, in units, and how it is turned, in degrees. */
export type GroceryPart = { shape: 'box' | 'sphere' | 'cylinder' | 'cone'; colour: number; size: [number, number, number]; at?: [number, number, number]; turn?: [number, number, number] }
/** `icon` is the same thing drawn flat, in a square 24 across. */
export type Grocery = { name: string; parts: GroceryPart[]; icon: string }

const cream = 0xfff6e0, steel = 0xcfd6dd
/** The list in the order of the road (layouts/supermarket.ts): each thing lies where the shop keeps it. */
export const groceries: Grocery[] = [
  { name: 'lollipop', parts: [{ shape: 'cylinder', colour: cream, size: [5, 44, 5], at: [0, 22, 0] }, { shape: 'sphere', colour: 0xff4f8b, size: [34, 34, 34], at: [0, 52, 0] }, { shape: 'cylinder', colour: 0xffffff, size: [35, 5, 35], at: [0, 52, 0], turn: [0, 0, 35] }],
    icon: '<path d="M12 13V23" stroke="#fff6e0" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="8.5" r="6.8" fill="#ff4f8b"/><path d="M7 5.6Q12 9 17 11.4" stroke="#fff" stroke-width="2" fill="none"/>' },
  { name: 'toilet roll', parts: [{ shape: 'cylinder', colour: 0xffffff, size: [44, 40, 44], at: [0, 20, 0] }, { shape: 'cylinder', colour: 0xb9a48a, size: [17, 41, 17], at: [0, 20.2, 0] }, { shape: 'box', colour: 0xffffff, size: [3, 30, 22], at: [22, 15, 14] }],
    icon: '<rect x="4" y="4.5" width="16" height="16" rx="3" fill="#fff"/><ellipse cx="12" cy="6.4" rx="8" ry="3.2" fill="#f1efe9" stroke="#c9c2b4" stroke-width=".8"/><ellipse cx="12" cy="6.4" rx="2.8" ry="1.2" fill="#b9a48a"/>' },
  { name: 'cereal', parts: [{ shape: 'box', colour: 0xf2b51d, size: [38, 54, 14], at: [0, 27, 0] }, { shape: 'box', colour: 0xd3222c, size: [38.6, 14, 14.6], at: [0, 44, 0] }, { shape: 'cylinder', colour: 0xfff6e0, size: [22, 15.4, 22], at: [0, 20, 0], turn: [90, 0, 0] }],
    icon: '<rect x="5" y="1.5" width="14" height="21" rx="1" fill="#f2b51d"/><rect x="5" y="3.5" width="14" height="5.5" fill="#d3222c"/><circle cx="12" cy="15.5" r="4.4" fill="#fff6e0"/>' },
  { name: 'pop', parts: [{ shape: 'cylinder', colour: 0xe2542b, size: [26, 38, 26], at: [0, 19, 0] }, { shape: 'cylinder', colour: 0xffffff, size: [27, 12, 27], at: [0, 20, 0] }, { shape: 'cone', colour: 0xe2542b, size: [26, 18, 26], at: [0, 47, 0] }, { shape: 'cylinder', colour: 0xe2542b, size: [10, 10, 10], at: [0, 55, 0] }, { shape: 'cylinder', colour: 0x2f6fd0, size: [12, 6, 12], at: [0, 62, 0] }],
    icon: '<path d="M10 2.5h4v4l2.6 4.2V21a1.6 1.6 0 0 1-1.6 1.6H9A1.6 1.6 0 0 1 7.4 21V10.7L10 6.5z" fill="#e2542b"/><rect x="7.4" y="12.5" width="9.2" height="4.6" fill="#fff"/><rect x="9.6" y="1.2" width="4.8" height="2.6" rx=".8" fill="#2f6fd0"/>' },
  { name: 'ice lolly', parts: [{ shape: 'box', colour: 0xd9b27a, size: [6, 26, 3], at: [0, 13, 0] }, { shape: 'box', colour: 0xff8a2a, size: [26, 30, 12], at: [0, 38, 0] }, { shape: 'cylinder', colour: 0xff8a2a, size: [26, 12, 26], at: [0, 53, 0], turn: [90, 0, 0] }, { shape: 'box', colour: 0xffd23d, size: [27, 9, 12.6], at: [0, 34, 0] }],
    icon: '<rect x="10.6" y="15" width="2.8" height="8" rx="1.2" fill="#d9b27a"/><rect x="6.5" y="1.5" width="11" height="15.5" rx="5" fill="#ff8a2a"/><rect x="6.5" y="9" width="11" height="3.4" fill="#ffd23d"/>' },
  { name: 'bread', parts: [{ shape: 'box', colour: 0xc98a45, size: [50, 20, 26], at: [0, 10, 0] }, { shape: 'sphere', colour: 0xb8742f, size: [54, 30, 30], at: [0, 20, 0] }, ...[-13, 0, 13].map((x): GroceryPart => ({ shape: 'box', colour: 0xf1d29b, size: [3, 4, 20], at: [x, 34.5, 0], turn: [0, 25, 0] }))],
    icon: '<path d="M3 20V12.5C3 6 21 6 21 12.5V20z" fill="#b8742f"/><rect x="3" y="14.5" width="18" height="5.5" fill="#c98a45"/><path d="M8 9.2l2 3M12 8.6l2 3M16 9.2l2 3" stroke="#f1d29b" stroke-width="1.5" stroke-linecap="round"/>' },
  { name: 'beans', parts: [{ shape: 'cylinder', colour: 0x1f9aa8, size: [36, 44, 36], at: [0, 22, 0] }, { shape: 'cylinder', colour: steel, size: [37, 4, 37], at: [0, 44, 0] }, { shape: 'cylinder', colour: steel, size: [37, 4, 37], at: [0, 2, 0] }, { shape: 'cylinder', colour: 0xe2702b, size: [37, 16, 37], at: [0, 23, 0] }],
    icon: '<rect x="5.5" y="3" width="13" height="18" rx="1.5" fill="#1f9aa8"/><rect x="5.5" y="9" width="13" height="6.5" fill="#e2702b"/><rect x="5.5" y="2.4" width="13" height="2" rx="1" fill="#cfd6dd"/><rect x="5.5" y="19.6" width="13" height="2" rx="1" fill="#cfd6dd"/>' },
  { name: 'eggs', parts: [{ shape: 'box', colour: 0x9aa39a, size: [54, 12, 24], at: [0, 6, 0] }, ...[-17, 0, 17].map((x): GroceryPart => ({ shape: 'sphere', colour: 0xfff3dc, size: [16, 22, 16], at: [x, 19, 0] }))],
    icon: '<rect x="1.5" y="14" width="21" height="6" rx="1.5" fill="#9aa39a"/><ellipse cx="6" cy="11.5" rx="3.2" ry="4.4" fill="#fff3dc"/><ellipse cx="12" cy="11.5" rx="3.2" ry="4.4" fill="#fff3dc"/><ellipse cx="18" cy="11.5" rx="3.2" ry="4.4" fill="#fff3dc"/><rect x="1.5" y="14" width="21" height="2" fill="#838c83"/>' },
  { name: 'milk', parts: [{ shape: 'box', colour: 0xffffff, size: [28, 40, 28], at: [0, 20, 0] }, { shape: 'box', colour: 0x2f7fe0, size: [28.6, 13, 28.6], at: [0, 18, 0] }, { shape: 'box', colour: 0xffffff, size: [20, 20, 28], at: [0, 40, 0], turn: [0, 0, 45] }, { shape: 'box', colour: 0xe8edf2, size: [4, 9, 28], at: [0, 57, 0] }],
    icon: '<path d="M6.5 9.5L12 3.5l5.5 6V22h-11z" fill="#fff"/><rect x="10.8" y="1.2" width="2.4" height="3.6" fill="#e8edf2"/><rect x="6.5" y="12.5" width="11" height="5" fill="#2f7fe0"/>' },
  { name: 'pizza', parts: [{ shape: 'cylinder', colour: 0xe0b060, size: [54, 5, 54], at: [0, 30, 0], turn: [58, 0, 0] }, { shape: 'cylinder', colour: 0xf4cf52, size: [45, 5.6, 45], at: [0, 30, 0], turn: [58, 0, 0] },
    // Its slices of sausage lie on it, tipped as it is.
    ...[[-10, 9], [10, 8], [1, -3], [-12, -9], [12, -10]].map(([u, v]): GroceryPart => ({ shape: 'cylinder', colour: 0xc8321f, size: [10, 6.6, 10], at: [u, 30 + .85 * v, -.53 * v], turn: [58, 0, 0] }))],
    icon: '<circle cx="12" cy="12" r="10.2" fill="#e0b060"/><circle cx="12" cy="12" r="8.2" fill="#f4cf52"/><circle cx="8.5" cy="9" r="1.9" fill="#c8321f"/><circle cx="15" cy="8.5" r="1.9" fill="#c8321f"/><circle cx="12" cy="13.5" r="1.9" fill="#c8321f"/><circle cx="7.8" cy="15" r="1.7" fill="#c8321f"/><circle cx="16" cy="15.2" r="1.7" fill="#c8321f"/>' },
  { name: 'carrot', parts: [{ shape: 'cone', colour: 0xf07a1c, size: [20, 52, 20], at: [0, 28, 0], turn: [0, 0, 180] }, ...[-1, 0, 1].map((k): GroceryPart => ({ shape: 'box', colour: 0x3fa64a, size: [4, 18, 4], at: [k * 5, 61, 0], turn: [0, 0, -k * 24] }))],
    icon: '<path d="M7.5 7.5h9L12 23z" fill="#f07a1c"/><path d="M12 7.5V2M12 7.5L8.5 3M12 7.5L15.5 3" stroke="#3fa64a" stroke-width="2.2" stroke-linecap="round"/>' },
  { name: 'bananas', parts: [...[-1, 0, 1].map((k): GroceryPart => ({ shape: 'sphere', colour: 0xffd92e, size: [50, 13, 13], at: [0, 16 + (1 - Math.abs(k)) * 3, k * 9], turn: [0, k * 14, 0] })),
    ...[-1, 1].map((side): GroceryPart => ({ shape: 'sphere', colour: 0xffd92e, size: [20, 12, 12], at: [side * 22, 25, 0], turn: [0, 0, side * 50] })), { shape: 'box', colour: 0x6b4a1e, size: [7, 9, 9], at: [-29, 34, 0] }],
    icon: '<path d="M3.5 6.5C5 15.5 12 19.5 21 16.5c-4 6-17 6-19.5-9z" fill="#ffd92e"/><path d="M3.5 6.5C7 12 13 15 21 16.5" stroke="#e0b21a" stroke-width="1" fill="none"/><rect x="1.8" y="4" width="2.8" height="3.4" rx=".6" fill="#6b4a1e"/>' },
]

/** How each thing on the list stands: fetched, the next one, missed (driven past), or still to come. */
export type Listed = 'got' | 'next' | 'missed' | 'later'
export function listed(pickups: readonly { taken: boolean; shown: boolean }[]): Listed[] {
  const next = pickups.findIndex(pickup => pickup.shown && !pickup.taken)
  return pickups.map((pickup, i) => pickup.taken ? 'got' : i === next ? 'next' : next < 0 || i < next ? 'missed' : 'later')
}

/** The list as a page off a notepad: every thing in order, four to a line, ticked as it is fetched, with a ring round the next and a line
 *  through whatever was driven past. */
export function shoppingList(states: readonly Listed[]) {
  const across = 4, cell = 30, down = Math.ceil(states.length / across), wide = across * cell + 8, tall = down * cell + 16
  const items = states.map((state, i) => {
    const x = 4 + (i % across) * cell, y = 12 + Math.floor(i / across) * cell, { icon } = groceries[i % groceries.length]
    const mark = state === 'got' ? '<path d="M15 19l4 4 8-10" stroke="#fff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M15 19l4 4 8-10" stroke="#1f9d55" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'
      : state === 'missed' ? '<path d="M5 25L25 5" stroke="#c8321f" stroke-width="2.6" stroke-linecap="round"/>'
      : state === 'next' ? '<rect x="1.5" y="1.5" width="27" height="27" rx="7" fill="none" stroke="#ff9809" stroke-width="3"><animate attributeName="stroke-opacity" values="1;.35;1" dur="1s" repeatCount="indefinite"/></rect>' : ''
    return `<g transform="translate(${x} ${y})">${state === 'next' ? '<rect x="1.5" y="1.5" width="27" height="27" rx="7" fill="#ffd98a"/>' : ''}<g transform="translate(3 3)" opacity="${state === 'got' ? .38 : state === 'missed' ? .3 : 1}"><g stroke="rgba(58,49,40,.35)" stroke-width=".6">${icon}</g></g>${mark}</g>`
  }).join('')
  return `<svg class="shopping-list" viewBox="0 0 ${wide} ${tall}" role="img" aria-label="Shopping list" style="display:block"><rect width="${wide}" height="${tall}" rx="5" fill="#fbf4dc"/><path d="M0 9H${wide}" stroke="#d9b9a0" stroke-width="1"/>${
    Array.from({ length: 7 }, (_, k) => `<circle cx="${10 + k * (wide - 20) / 6}" cy="4.5" r="2" fill="#14181c" fill-opacity=".55"/>`).join('')}${items}</svg>`
}
