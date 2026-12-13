import { createHmac } from 'node:crypto'

export function roomIceServers(roomCode: string, slot: number): RTCIceServer[] {
  const stun = (process.env.RALLY_STUN_URLS ?? '').split(',').map(url => url.trim()).filter(url => /^stuns?:/.test(url))
  const turn = (process.env.RALLY_TURN_URLS ?? '').split(',').map(url => url.trim()).filter(url => /^turns?:/.test(url))
  const secret = process.env.RALLY_TURN_SECRET
  const servers: RTCIceServer[] = stun.length ? [{ urls: stun }] : []
  if (turn.length && secret) {
    const username = `${Math.floor(Date.now() / 1000) + 8 * 3600}:${roomCode}-${slot}`
    const credential = createHmac('sha1', secret).update(username).digest('base64')
    servers.push({ urls: turn, username, credential })
  }
  return servers
}
