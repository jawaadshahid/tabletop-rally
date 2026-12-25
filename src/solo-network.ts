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
