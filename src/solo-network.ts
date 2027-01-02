// Preserve explicit comparisons and keep invitations out of solo practice.
export function applyPracticeDefaults(url: URL) {
  const params = url.searchParams
  if (params.has('room')) return
  if (!params.has('rtt')) params.set('rtt', '80')
  if (!params.has('metrics')) params.set('metrics', '1')
}

// Only the development solo entry point opts into a private practice room.
export function practiceRtt(url: URL, dev: boolean) {
  const value = url.searchParams.get('rtt')
  if (!dev || url.searchParams.has('room') || !value || !/^\d{1,3}$/.test(value)) return
  const ms = Number(value)
  if (ms <= 500) return ms
}

// Keep the real socket and playback clock running. Never deliver delayed
// inputs or snapshots to a new connection after a disconnect.
export function afterTransit(socket: Pick<WebSocket, 'readyState'>, rtt: number, deliver: () => void) {
  if (!rtt) return deliver()
  setTimeout(() => {
    if (socket.readyState === 1) deliver()
  }, rtt / 2)
}

// Deterministic extra delay on every twentieth snapshot in development practice.
export function practiceJitter(url: URL, dev: boolean) {
  const value = url.searchParams.get('jitter')
  if (practiceRtt(url, dev) === undefined || !value || !/^\d{1,3}$/.test(value)) return 0
  return Number(value) <= 250 ? Number(value) : 0
}

// One queue per socket. Later messages can be ready first but WebSocket delivery
// remains ordered, even when a spike spans several snapshot intervals.
export function inboundTransit(socket: Pick<WebSocket, 'readyState'>, rtt: number, jitter: number) {
  let snapshots = 0
  const queue: { ready: boolean; deliver: () => void }[] = []
  return (snapshot: boolean, deliver: () => void) => {
    if (!jitter) return afterTransit(socket, rtt, deliver)
    // Negative jitter selects the development Battle trace. Preserve socket ordering.
    const extra = jitter < 0 ? Math.sin(++snapshots * 2.4) * -jitter
      : snapshot && ++snapshots % 20 === 0 ? jitter : 0
    const item = { ready: false, deliver }
    queue.push(item)
    setTimeout(() => {
      if (socket.readyState !== 1) {
        queue.length = 0
        return
      }
      item.ready = true
      while (queue[0]?.ready && socket.readyState === 1) queue.shift()!.deliver()
    }, rtt / 2 + extra)
  }
}
