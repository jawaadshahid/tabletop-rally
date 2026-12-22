import { createHmac } from 'node:crypto'

export function roomIceServers(roomCode: string, slot: number): RTCIceServer[] {
  const turn = (process.env.RALLY_TURN_URLS ?? '').split(',').map(url => url.trim()).filter(url => /^turns?:/.test(url))
  const secret = process.env.RALLY_TURN_SECRET
  // Respect private deployments and an explicit empty value (LAN only).
  const fallback = turn.length && secret ? '' : 'stun:stun.cloudflare.com:3478'
  const stun = (process.env.RALLY_STUN_URLS ?? fallback).split(',').map(url => url.trim()).filter(url => /^stuns?:/.test(url))
  const servers: RTCIceServer[] = stun.length ? [{ urls: stun }] : []
  if (turn.length && secret) {
    const username = `${Math.floor(Date.now() / 1000) + 8 * 3600}:${roomCode}-${slot}`
    const credential = createHmac('sha1', secret).update(username).digest('base64')
    servers.push({ urls: turn, username, credential })
  }
  return servers
}
