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

const ttl = 3600

async function cloudflareTurn(key: string, token: string): Promise<RTCIceServer> {
  const response = await fetch(
    'https://rtc.live.cloudflare.com/v1/turn/keys/' + encodeURIComponent(key) + '/credentials/generate-ice-servers',
    {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(3500),
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl }),
    },
  )
  if (!response.ok) throw new Error('TURN credential request failed')
  const { iceServers } = await response.json()
  // Keep the game's STUN settings. Only forward browser-compatible TURN routes.
  for (const server of iceServers) {
    if (!server || typeof server.username !== 'string' || !server.username ||
        typeof server.credential !== 'string' || !server.credential) continue
    const urls = [server.urls].flat().filter((url): url is string =>
      typeof url === 'string' && /^turns?:turn\.cloudflare\.com:(3478|5349|443|80)(\?transport=(udp|tcp))?$/.test(url))
    if (urls.length) return { urls, username: server.username, credential: server.credential }
  }
  throw new Error('Missing TURN routes')
}

// One subscription per socket. Roster changes never mint credentials for other drivers.
export function voiceSession(code: string, slot: number, publish: (servers?: RTCIceServer[]) => void) {
  const key = process.env.CLOUDFLARE_TURN_KEY_ID?.trim()
  const token = process.env.CLOUDFLARE_TURN_API_TOKEN?.trim()
  let joined = false
  let pending = false
  let cached: RTCIceServer | undefined
  let refreshAt = 0
  let expires = 0
  let timer: ReturnType<typeof setTimeout> | undefined

  async function update() {
    if (pending) return
    if (key && token && Date.now() >= refreshAt) {
      pending = true
      try {
        cached = await cloudflareTurn(key, token)
        expires = Date.now() + ttl * 1000
        refreshAt = expires - 5 * 60_000
      } catch {
        // Keep a valid previous credential during temporary outages. Never log secrets.
        refreshAt = Date.now() + 60_000
        console.warn('Cloudflare TURN unavailable. Retrying in one minute while voice is active.')
      } finally {
        pending = false
      }
    }
    if (!joined) return
    const servers = roomIceServers(code, slot)
    if (cached && Date.now() < expires) servers.push(cached)
    publish(servers)
    if (key && token) timer = setTimeout(update, Math.max(1, refreshAt - Date.now())).unref()
  }

  return (active: boolean) => {
    if (joined === active) return
    joined = active
    clearTimeout(timer)
    if (active) void update()
    else publish()
  }
}
