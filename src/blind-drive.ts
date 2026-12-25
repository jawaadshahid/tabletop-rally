import { PlaytestMetrics } from './playtest-metrics.ts'

export type Variant = 'baseline' | 'rate' | 'buffer' | 'combined'
type Rating = { response: number; smoothness: number; report: string }
type Pair = { order: Variant[]; runs: Rating[] }

export function newPair(variant: Variant, random = Math.random): Pair {
  return { order: random() < .5 ? ['baseline', variant] : [variant, 'baseline'], runs: [] }
}

export function settingsFor(variant: Variant) {
  return {
    hz: variant === 'rate' || variant === 'combined' ? 30 : 20,
    responsive: variant === 'buffer' || variant === 'combined',
  }
}

export function describe(variant: Variant) {
  const { hz, responsive } = settingsFor(variant)
  return hz + ' Hz · ' + (responsive ? '50–100 ms adaptive + stall protection' : '75–150 ms original')
}

// Only instantiated by the development solo entry point. A fresh page per run
// gives both runs the same starting grid and discards old timers and sockets.
export function blindDrive(url: URL, track: string, rtt: number, jitter: number) {
  const choice = url.searchParams.get('ab')
  const variant = choice === 'rate' || choice === 'buffer' ? choice : 'combined'
  const label = track + ' · ' + rtt + ' ms added RTT · ' + jitter + ' ms jitter'
  const key = 'blind-drive-v1/' + label + '/' + variant
  // A pair needs tab-local state across the room reload.
  let saved: string | null
  try {
    saved = sessionStorage.getItem(key)
    sessionStorage.setItem(key, saved ?? JSON.stringify(newPair(variant)))
    saved = sessionStorage.getItem(key)
  } catch {
    alert('Enable session storage to compare runs. Opening ordinary practice.')
    return undefined
  }
  const pair: Pair = saved ? JSON.parse(saved) : newPair(variant)
  const index = pair.runs.length
  const config = settingsFor(pair.order[index] ?? 'baseline')
  const metrics = new PlaytestMetrics(true)
  const dialog = document.createElement('dialog')
  dialog.className = 'drive-comparison'
  document.body.append(dialog)
  dialog.addEventListener('cancel', event => event.preventDefault())
  let began = 0, done = false, verified = false, seconds = -1
  let lastSend = 0, lastArrival = 0, lastFrame = 0, holdStart = 0
  let rateChange = 0, frames = 0, lastRate = 1
  const incidents: string[] = []
  const stamp = (now: number, message: string) => {
    if (incidents.length < 30) incidents.push(((now - began) / 1000).toFixed(2) + 's ' + message)
  }

  function show(title: string, message: string) {
    const heading = document.createElement('h2')
    heading.textContent = title
    const description = document.createElement('p')
    description.textContent = message
    dialog.replaceChildren(heading, description)
    if (!dialog.open) dialog.showModal()
  }

  function action(label: string, click: () => void) {
    const button = document.createElement('button')
    button.textContent = label
    button.onclick = click
    dialog.append(button)
    return button
  }

  function retry() {
    action('Retry this run', () => location.reload())
  }

  function interrupt(reason: string) {
    if (done) return
    done = true
    show('Run interrupted', reason + ' This run will not be scored.')
    retry()
  }

  function reveal() {
    done = true
    show('Both runs complete', label + ' · Higher ratings are better.')
    const reports = pair.runs.map((run, i) => {
      const title = 'Run ' + (i + 1) + ' · ' + describe(pair.order[i])
      const scores = 'Response ' + run.response + '/10 · Smoothness ' + run.smoothness + '/10'
      const detail = document.createElement('details')
      const summary = document.createElement('summary')
      summary.textContent = title + '\n' + scores
      const data = document.createElement('pre')
      data.textContent = run.report
      detail.append(summary, data)
      dialog.append(detail)
      return [title, scores, run.report].join('\n')
    })
    action('Save results', () => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([[label, ...reports].join('\n\n')], { type: 'text/plain' }))
      link.download = 'drive-' + track + '-' + Date.now() + '.txt'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    })
    action('New pair', () => { sessionStorage.removeItem(key); location.reload() })
  }

  function score() {
    if (!metrics.changes) return interrupt('No confirmed steering changes.')
    done = true
    const report = [metrics.summary(), 'Mean playback speed change per frame ' +
      (100 * rateChange / Math.max(1, frames)).toFixed(2) + ' percentage points',
      'First 30 events · gaps ≥100 ms, holds ≥50 ms', ...incidents].join('\n')
    show('Rate run ' + (index + 1), '1 = poor · 10 = excellent. Rate how quickly the car responded and how smoothly it moved.')
    const fields = ['Steering response', 'Smoothness'].map(name => {
      const label = document.createElement('label')
      label.textContent = name
      const field = document.createElement('select')
      field.add(new Option('Choose', ''))
      for (let i = 1; i <= 10; i++) field.add(new Option(String(i), String(i)))
      label.append(field)
      dialog.append(label)
      return field
    })
    const save = action(index ? 'Reveal results' : 'Continue to run 2', () => {
      pair.runs.push({ response: Number(fields[0].value), smoothness: Number(fields[1].value), report })
      try {
        sessionStorage.setItem(key, JSON.stringify(pair))
      } catch {
        pair.runs.pop()
        alert('Could not save this rating. Free some browser storage and try again.')
        return
      }
      if (index) reveal()
      else location.reload()
    })
    save.disabled = true
    for (const field of fields) field.onchange = () => { save.disabled = fields.some(f => !f.value) }
    retry()
  }

  if (index === 2) reveal()
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && began) interrupt('Page hidden.')
  })

  return {
    ...config, metrics,
    get done() { return done },
    interrupt,
    snapshot(timing: [number, number] | undefined, idle: boolean | undefined, now: number) {
      if (done) return
      if (!timing || timing[0] !== config.hz) return interrupt('Restart the development server to enable comparisons.')
      verified = true
      const sent = timing[1]
      if (began && !idle && lastArrival && Math.max(now - lastArrival, sent - lastSend) >= 100)
        stamp(now, 'send gap ' + Math.round(sent - lastSend) + ' ms · arrival gap ' + Math.round(now - lastArrival) + ' ms')
      lastSend = sent
      lastArrival = idle ? 0 : now
    },
    update(gas: boolean, hud: Element, sub: Element) {
      if (done || !verified) return
      const now = performance.now()
      if (!began && gas) {
        metrics.reset(now)
        began = now
        seconds = -1
        lastArrival = 0
      }
      const remaining = began ? Math.ceil(60 - (now - began) / 1000) : 60
      if (seconds !== remaining) {
        seconds = remaining
        hud.textContent = 'Run ' + (index + 1) + '/2'
        sub.textContent = began ? remaining + 's remaining' : 'Gas to start'
      }
      if (remaining <= 0) score()
    },
    frame(holding: boolean, rate: number, now: number) {
      if (!began || done) return
      if (lastFrame && now - lastFrame >= 100) stamp(now, 'frame gap ' + Math.round(now - lastFrame) + ' ms')
      if (holding && !holdStart) holdStart = lastFrame || now
      if (!holding && holdStart) {
        if (now - holdStart >= 50) stamp(now, 'hold ' + Math.round(now - holdStart) + ' ms')
        holdStart = 0
      }
      rateChange += Math.abs(rate - lastRate)
      frames++
      lastRate = rate
      lastFrame = now
    },
  }
}
