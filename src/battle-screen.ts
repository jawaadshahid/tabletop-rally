import { groundScale, yaw } from './isometric.ts'
import { blocks, pockets, tower, pads, safe, switches, train, barrage, names, ring } from './arena.ts'
import { battleWarning } from './audio.ts'
import type { RoomSnapshot } from './room-protocol.ts'
import type { Controls } from './driving.ts'
import type { Point } from './projectiles.ts'
export function battleScreen(
  area: HTMLElement,
  colours: string[],
  send: (round: number, seq: number, target?: number) => void,
) {
  const pedals = document.querySelector<HTMLElement>('.controls .pedals')!
  const canvas = document.createElement('canvas'),
    fire = document.createElement('button')
  canvas.style.cssText = 'position:absolute;inset:0;z-index:1;pointer-events:none'
  fire.style.cssText =
    'position:absolute;right:max(14px,env(safe-area-inset-right));bottom:max(145px,env(safe-area-inset-bottom));z-index:6;padding:14px;border-radius:24px;background:#ffca66;color:#142239;touch-action:none'
  const layer = document.createElement('div')
  layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:5'
  // A second finger does not generate a click while the stick owns the primary touch.
  // Handle each press once and retain keyboard / assistive activation.
  function bindUse(button: HTMLButtonElement, target?: number) {
    button.onpointerdown = (event) => {
      if (event.button !== 0 || button.disabled) return
      event.preventDefault()
      button.setPointerCapture(event.pointerId)
      use(target)
    }
    button.onclick = (event) => {
      if (event.detail === 0) use(target)
    }
  }
  const targets = colours.map((colour, i) => {
    const b = document.createElement('button')
    b.style.cssText =
      'position:absolute;border:3px dashed ' +
      colour +
      ';border-radius:50%;width:52px;height:52px;background:#1c294877;pointer-events:auto;touch-action:none'
    b.textContent = 'P' + (i + 1)
    bindUse(b, i)
    layer.append(b)
    return b
  })
  layer.hidden = canvas.hidden = fire.hidden = true
  area.append(canvas)
  area.parentElement!.append(layer, fire)
  const heard: number[] = []
  let round = -1,
    seq = 0,
    select = false,
    item = '',
    gas = 0,
    waiting = 0
  function use(target?: number) {
    if (fire.hidden || fire.disabled || !item) return
    if (item === 'homing' && target === undefined) {
      select = !select
      return
    }
    if (target !== undefined && (!select || targets[target].hidden)) return
    select = false
    send(round, seq + 1, target)
    waiting = performance.now() + 450
  }
  bindUse(fire)
  addEventListener('keydown', (e) => {
    if (!e.repeat && (e.code === 'KeyF' || e.code === 'Space') && !document.querySelector('dialog[open]')) use()
  })
  return {
    update(s: RoomSnapshot | undefined, slot: number | undefined, input: Controls) {
      const v = s?.battle
      if (!v || !s || slot === undefined || s.race.phase === 'finished') {
        if (!canvas.hidden) {
          document.body.classList.remove('brawling')
          canvas.hidden = fire.hidden = layer.hidden = true
          select = false
          gas = waiting = 0
        }
        return
      }
      document.body.classList.add('brawling')
      canvas.hidden = layer.hidden = false
      const lives = s.race.lives!,
        alive = s.players.filter((p) => lives[p.slot]),
        me = alive.find((p) => p.slot === slot),
        focus = me ?? alive[0]
      if (!focus) return
      const [weapon, ammo, shield, immune, stun, out, battery] = v.items[slot]
      if (input.aim !== undefined) {
        const angle = input.aim + yaw
        input.aim = Math.atan2(Math.sin(angle) * groundScale, Math.cos(angle))
      }
      if (round !== s.round) {
        heard.length = 0
        gas = waiting = 0
      }
      if (round !== s.round || weapon !== 'homing' || !me || stun > v.tick) select = false
      round = s.round
      item = weapon ?? ''
      seq = v.ack[slot]
      const now = performance.now()
      const pedalTop = pedals.getBoundingClientRect().top
      fire.style.bottom = (pedalTop ? area.clientHeight - pedalTop + 20 : 110) + 'px'
      fire.hidden = !me || s.race.phase !== 'racing'
      fire.disabled = !item || stun > v.tick || now < waiting
      const title = select ? 'Cancel' : item ? item.toUpperCase() + ' ×' + ammo : 'Find ★'
      if (fire.textContent !== title) fire.textContent = title
      if (input.gas || input.boost) gas = now + 450
      else if (input.brake) gas = 0
      else if (now < gas && (select || now < waiting)) input.gas = true
      const w = area.clientWidth,
        h = area.clientHeight,
        z = Math.min(w, h) / 1120
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
      }
      const g = canvas.getContext('2d')!,
        c = focus.car
      const tick = v.tick,
        seconds = tick / 120,
        r = safe(seconds)
      function circle(x: number, y: number, r: number, colour: string, stroke = 0) {
        g.beginPath()
        g.arc(x, y, r, 0, 7)
        if (stroke) {
          g.strokeStyle = colour
          g.lineWidth = stroke
          g.stroke()
        } else {
          g.fillStyle = colour
          g.fill()
        }
      }
      function label(x: number, y: number, text: string, size = 14, colour = '#fffcdf') {
        g.font = 'bold ' + size + 'px system-ui'
        g.textAlign = 'center'
        g.fillStyle = colour
        g.fillText(text, x, y + size * 0.33)
      }
      function point(p: Point) {
        return { x: w / 2 + z * (p.x - c.x), y: h / 2 + z * (p.y - c.y) }
      }
      g.fillStyle = '#132339'
      g.fillRect(0, 0, w, h)
      g.save()
      g.translate(w / 2, h / 2)
      g.scale(z, z)
      g.translate(-c.x, -c.y)
      circle(0, 0, 1500, '#a44e64')
      circle(0, 0, r, '#285267')
      for (let i = 100; i <= 1500; i += 100) circle(0, 0, i, '#ffffff12', 3)
      circle(0, 0, 1500, '#ffca88', 36)
      for (let i = 0; i < 600 && r < 1500; i++) {
        const l = 1500 - ((1500 - r) * (i % 71)) / 71
        circle(Math.cos(i * 7) * l, Math.sin(i * 7) * l, 19, colours[i % 4])
      }
      for (const p of pockets)
        for (let i = 0; i < 26; i++) {
          const x = p.x + 17 * Math.sqrt(i) * Math.cos(i * 4),
            y = p.y + 17 * Math.sqrt(i) * Math.sin(i * 4)
          circle(x, y, 20, colours[i % 4])
          circle(x - 6, y - 7, 5, '#ffffff99')
        }
      for (let i = 0; i < 4; i++) {
        g.rotate(Math.PI / 2)
        g.fillStyle = '#598e97'
        g.fillRect(-100, 200, 200, 240)
        for (let j = 230; j < 440; j += 38) {
          g.fillStyle = '#84b6af'
          g.fillRect(-95, j, 190, 9)
        }
      }
      g.fillStyle = '#74b1aa'
      g.fillRect(-205, -205, 410, 410)
      blocks.forEach((b, i) => {
        g.save()
        g.translate(b.x, b.y)
        g.rotate(b.angle)
        g.fillStyle = '#1f3448'
        g.fillRect(-96, -82, 192, 192)
        g.fillStyle = colours[i]
        g.fillRect(-96, -96, 192, 192)
        g.lineWidth = 8
        g.strokeStyle = '#fff3da'
        g.strokeRect(-82, -82, 164, 164)
        label(0, 0, 'ABCD'[i], 127, '#21394d')
        g.restore()
      })
      pads(r).forEach((p, i) => {
        const left = Math.ceil((v.pads[i] - tick) / 120)
        circle(p.x, p.y, 45, left > 0 ? '#193651' : i === 6 ? '#ffbd55' : '#a4fadd')
        label(p.x, p.y, left > 0 ? String(left) : '★', 40, left > 0 ? 'white' : '#193651')
      })
      switches.forEach((p, i) => {
        const [start, , , x, y] = v.hazards[i],
          age = (tick - start) / 120,
          cool = Math.ceil([15, 10, 20, 15][i] - age),
          warning = age < 1
        const color = warning ? '#ff565e' : cool > 0 ? '#536274' : '#fb9675'
        circle(p.x, p.y, 64, color)
        label(p.x, p.y, names[i] + (cool > 0 ? ' ' + cool : ''), 25)
        if (warning && heard[i] !== v.hazards[i][1]) {
          heard[i] = v.hazards[i][1]
          battleWarning(i)
        }
        if (age >= [3, 3, 1.25, 6][i]) return
        g.fillStyle = warning ? '#ff42545a' : '#ef9362'
        if (i === 0) {
          g.fillRect(-1300, -870, 2600, 180)
          if (!warning) {
            const a = train(age - 1)
            g.fillRect(a.x - 100, a.y - 70, 200, 140)
            label(a.x, a.y, 'TRAIN', 38)
          }
        }
        if (i === 1) for (const b of barrage(Math.max(0, age - 1))) circle(b.x, b.y, 73, color)
        if (i === 2) {
          circle(x, y, 200, warning ? '#191a3555' : '#ffc499')
          label(x, y, warning ? '!' : '✋', 115)
        }
        if (i === 3) g.fillRect(tower.x - 55, -285, 110, 570)
      })
      for (const [x, y, k, start] of v.drops) {
        circle(
          x,
          y,
          k === 'pulse' ? 260 : 39,
          k === 'oil' ? '#11202c' : k === 'pulse' ? '#ffc86788' : tick - start < 72 ? '#ffd369' : '#ff5362',
        )
        label(x, y, k, 25)
      }
      for (const [x, y, , kind, owner] of v.shots) {
        circle(x, y, 19, colours[owner])
        circle(x, y, 10, kind === 'homing' ? 'red' : 'white')
      }
      if (seconds >= 170) {
        g.setLineDash([22, 15])
        circle(0, 0, safe(seconds + 10), '#ffe088', 6)
        g.setLineDash([])
      }
      for (const p of alive) {
        const { x, y, heading, z: height } = p.car
        g.save()
        g.translate(x, y)
        g.rotate(heading)
        g.fillStyle = '#142134'
        g.fillRect(-32, -23, 64, 46)
        g.fillStyle = colours[p.slot]
        g.fillRect(-36, -18, 72, 36)
        g.fillStyle = '#233948'
        g.fillRect(1, -15, 13, 30)
        g.fillStyle = '#fffed3'
        g.fillRect(29, -14, 6, 28)
        g.restore()
        if (v.items[p.slot][3] > tick || v.items[p.slot][2]) circle(x, y, 48, '#bffaff', 6)
        label(x, y - 61, 'P' + (p.slot + 1) + ' ♥' + lives[p.slot] + ((height ?? 0) > 54 ? ' ↑' : ''), 14 / z)
      }
      g.restore()
      const placed: Point[] = []
      const cancelBox = select ? fire.getBoundingClientRect() : undefined
      targets.forEach((b, i) => {
        const p = alive.find((a) => a.slot === i)
        b.hidden = !select || !p || i === slot
        if (!b.hidden && p) {
          const { x, y } = point(p.car)
          // Keep edge targets clear of the HUD, Cancel and one another, including in a three-way chase.
          const minTop = h < 450 ? 62 : 135
          const maxTop = Math.max(minTop, Math.min(h - 62, pedalTop ? pedalTop - 62 : h - 100))
          let left = Math.min(w - 60, Math.max(8, x - 26))
          let top = Math.min(maxTop, Math.max(minTop, y - 26))
          if (cancelBox && top + 54 > cancelBox.top && left + 54 > cancelBox.left)
            left = Math.max(8, cancelBox.left - 56)
          if (top < 135 && Math.abs(left + 26 - w / 2) < 100)
            top = Math.min(maxTop, 135)
          const candidates = [0, 56, -56, 112, -112, 168, -168].map(offset => left + offset)
          left = candidates.find(l => l >= 8 && l <= w - 60 &&
            (!cancelBox || top + 54 <= cancelBox.top || l + 54 <= cancelBox.left) &&
            !placed.some(p => Math.abs(p.x - l) < 52 && Math.abs(p.y - top) < 52)) ?? left
          placed.push({ x: left, y: top })
          b.style.left = left + 'px'
          b.style.top = top + 'px'
        }
      })
      const mx = h < 520 ? 62 : w - 62,
        my = h < 520 ? 72 : 114
      circle(mx, my, 48, '#102135dd')
      circle(mx, my, (45 * r) / 1500, '#ffcf83', 1)
      for (const p of alive) circle(mx + p.car.x * 0.03, my + p.car.y * 0.03, 5, colours[p.slot])
      pads(r).forEach((p, i) => {
        if (v.pads[i] <= tick) circle(mx + p.x * 0.03, my + p.y * 0.03, 2, '#ffdf84')
      })
      const threat = v.shots.find((a) => a[5] === slot)
      const heading = threat ? Math.atan2(threat[1] - c.y, threat[0] - c.x) : 0
      if (threat) circle(w / 2 + 85 * Math.cos(heading), h / 2 + 85 * Math.sin(heading), 9, '#ff5858')
      const event = v.events.at(-1)
      if (event && tick - event[0] < 180)
        label(
          w / 2,
          124,
          'P' + (event[1] + 1) + ' ?1 ? ' + event[3] + (event[2] >= 0 ? ' by P' + (event[2] + 1) : ''),
          13,
        )
      const msg = !me
        ? 'SPECTATING P' + (focus.slot + 1)
        : out
          ? 'RETURN TO PIT ' + ((120 - out) / 120).toFixed(1)
          : stun > tick
            ? 'STUNNED'
            : threat
              ? 'MISSILE LOCK'
              : select
                ? 'Tap a target'
                : immune > tick
                  ? 'Protected'
                  : r < 1500
                    ? 'Sudden death'
                    : 'Ball Pit Brawl'
      label(w / 2, 78, s.race.countdown ? String(s.race.countdown) : msg, 16)
      label(
        w / 2,
        100,
        Math.floor(seconds) +
          's   ♥' +
          lives[slot] +
          (shield ? '  Shield' : '') +
          (battery ? '  Boost ' + battery : ''),
        14,
      )
    },
  }
}
