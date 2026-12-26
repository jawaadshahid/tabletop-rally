import type { Controls } from './driving.ts'
import { DeliveryTrace } from './delivery-trace.ts'
import { PlaytestMetrics } from './playtest-metrics.ts'

export function deliveryPlan(url: URL, dev: boolean, mode: string) {
  if (url.searchParams.has('room') || !['http:', 'https:'].includes(url.protocol)) return
  const enabled = url.searchParams.get('delivery') ?? (dev && mode === 'delivery' ? '1' : '0')
  if (enabled === '1') return dev ? [0, 80] : [0]
}

// Identical input pattern in fresh rooms. This exercises the normal rendered
// driving path, not lap completion or a human driver's choice of racing line.
export function scriptedInput(ms: number): Controls {
  const phase = Math.floor(ms / 500) % 4
  return { gas: true, brake: false, left: phase === 1, right: phase === 3 }
}

export interface DeliveryRun {
  trace: DeliveryTrace
  metrics: PlaytestMetrics
  fail: (message: string) => void
}

type Result = ReturnType<DeliveryTrace['finish']> & { driving: string }

export function deliveryTest(plan: number[], connect: (rtt: number, run: DeliveryRun) => void, disconnect: () => void) {
  const results: Result[] = []
  const pointer = matchMedia('(pointer: coarse)').matches ? 'touch' : 'fine'
  document.querySelector('footer')!.hidden = true
  const dialog = document.createElement('dialog')
  dialog.className = 'delivery-report'
  document.querySelector('main')!.append(dialog)
  const status = document.createElement('p')
  const headline = document.createElement('h2')
  const button = document.createElement('button')
  button.type = 'button'
  dialog.append(headline, status, button)
  dialog.addEventListener('cancel', event => event.preventDefault())
  const hud = document.querySelector('#lap-time')!
  const caption = document.querySelector('#lap-number')!
  const online = plan.length === 1
  let current: DeliveryRun | undefined
  let started: number | undefined, measuring: number | undefined, countdown = -1
  let timeout: ReturnType<typeof setTimeout> | undefined
  let timer: ReturnType<typeof setTimeout> | undefined

  function show(title: string, text: string, action: string, click: () => void) {
    headline.textContent = title
    status.textContent = text
    button.textContent = action
    button.onclick = click
    if (!dialog.open) dialog.showModal()
  }

  function stop() {
    current = undefined
    clearTimeout(timeout)
    clearTimeout(timer)
    disconnect()
  }

  function interrupt(message: string) {
    if (!current) return
    stop()
    show('Test interrupted', message + ' The interrupted run was discarded.', 'Retry run', start)
  }

  function start() {
    dialog.close()
    started = measuring = undefined
    countdown = -1
    const rtt = plan[results.length]
    hud.textContent = 'Loading…'
    caption.textContent = 'Delivery test'
    const run: DeliveryRun = { trace: new DeliveryTrace(rtt), metrics: new PlaytestMetrics(true),
      fail: (message: string) => { if (current === run) interrupt(message) } }
    current = run
    timeout = setTimeout(() => interrupt('No rendered snapshot within 45 seconds.'), 45000)
    connect(rtt, run)
  }

  function sampleTimer() {
    const due = performance.now() + 40
    timer = setTimeout(() => {
      if (!current) return
      current.trace.timer(due, performance.now())
      sampleTimer()
    }, 40)
  }

  function report() {
    const source = online ? 'hosted' : 'development'
    const summary = results.map(r =>
      `+${r.addedRttMs} ms RTT · ${r.activeIntervals} intervals\n` +
      `p99 gaps (ms) · server ${r.serverSend?.p99} / raw ${r.rawDispatch?.p99} / playback ${r.playbackArrival?.p99}\n` +
      `Timer p99 · ${r.timerLateness?.p99 ?? '—'} ms late\n` +
      `${r.bursts.length} arrival bursts · ${r.totalHoldMs} ms held`).join('\n\n')
    const data = JSON.stringify({ format: 1, track: 'desk', source, pointer, units: 'ms unless specified', results })
    show('Delivery results', summary, 'Save report', () => {
      const link = document.createElement('a')
      link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
      link.download = 'delivery-' + source + '-' + pointer + '-' + Date.now() + '.json'
      link.click()
      setTimeout(() => URL.revokeObjectURL(link.href), 5000)
    })
    const again = document.createElement('button')
    again.textContent = 'Start over'
    again.onclick = () => location.reload()
    dialog.append(again)
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) interrupt('Keep this tab visible and the screen awake.')
  })
  show('Home Office · Delivery test', (online ? 'One run with no artificial delay.' :
    'Two runs with 0 ms and 80 ms added round-trip delay.') +
    ' Each takes 65 seconds. The car steers automatically and may hit obstacles. Keep this tab visible and the screen awake. Save the local report at the end.',
    'Start test', start)

  return {
    interrupt,
    drive(now: number) {
      if (!current) return
      if (started === undefined) {
        started = now
        clearTimeout(timeout)
      }
      const elapsed = now - started
      if (elapsed >= 5000 && measuring === undefined) {
        measuring = now
        current.trace.begin(now)
        current.metrics.reset(now)
        sampleTimer()
      }
      const seconds = Math.ceil((measuring === undefined ? 5000 - elapsed : 60000 - (now - measuring)) / 1000)
      if (seconds !== countdown) {
        countdown = seconds
        hud.textContent = (measuring === undefined ? 'Warm-up ' : 'Test ') + seconds + 's'
        caption.textContent = `Run ${results.length + 1}/${plan.length} · +${plan[results.length]} ms`
      }
      if (measuring !== undefined && now - measuring >= 60000) {
        const result = current.trace.finish(now)
        if (!result.activeIntervals) return interrupt('No active snapshots received.')
        results.push({ ...result, driving: current.metrics.summary() })
        stop()
        if (results.length === plan.length) report()
        else start()
        return
      }
      return scriptedInput(elapsed)
    },
  }
}
