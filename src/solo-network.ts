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
