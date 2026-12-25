import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { parseDriverName } from '../src/room-protocol.ts'
import { validMix } from '../src/preferences.ts'

const digest = (key: string) => createHash('sha256').update(key).digest('hex')
const secret = () => randomBytes(24).toString('base64url')
const lifetime = 90 * 86400

// Keep both the database and its journal outside Vite's public project root.
export function profiles(path = process.env.RALLY_PROFILE_DB || join(homedir(), '.rally-profiles.sqlite')) {
  let db: DatabaseSync | undefined
  let windowEnd = 0, registrations = 0
  async function handle(req: IncomingMessage, res: ServerResponse) {
    function send(status: number, body: object = {}) {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(JSON.stringify(body))
    }
    if (req.method !== 'POST' || req.headers['content-type'] !== 'application/json' ||
        req.headers['sec-fetch-site'] === 'cross-site' ||
        (req.headers.origin && URL.parse(req.headers.origin)?.host !== req.headers.host)) return send(403)
    let raw = ''
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 2048) return send(413)
    }
    let input
    try { input = JSON.parse(raw) } catch { return send(400) }
    const { action, profile } = input ?? {}
    const session = digest(req.headers.cookie?.match(/(?:^|; *)rallySession=([\w-]{32})(?:;|$)/)?.[1] ?? '')
    const cookie = (token: string) => {
      const secure = req.headers.origin?.startsWith('https:') || req.headers['x-forwarded-proto'] === 'https'
      res.setHeader('Set-Cookie', 'rallySession=' + token + '; HttpOnly; SameSite=Lax; Path=/; Max-Age=' +
        (token ? lifetime : 0) + (secure ? '; Secure' : ''))
    }
    if (action === 'read' && !req.headers.cookie?.includes('rallySession=')) return send(200, { profile: null })
    if (!db) {
      const store = new DatabaseSync(path)
      store.exec(`CREATE TABLE IF NOT EXISTS drivers (id TEXT PRIMARY KEY, settings TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, driver TEXT NOT NULL, expires INTEGER NOT NULL);`)
      db = store
    }
    if (action === 'logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(session)
      cookie('')
      return send(200)
    }
    const now = Date.now()
    const current = db.prepare('SELECT driver FROM sessions WHERE token=? AND expires>?').get(session, now)?.driver
    let driver = current, code
    if (action === 'register' || action === 'save') {
      const name = parseDriverName(profile?.name)
      if (!name || !validMix(profile) || !('model' in profile) || typeof profile.model !== 'number' ||
          !Number.isInteger(profile.model) || profile.model < 0 || profile.model >= 8) return send(400)
      const { model, music, effects, song, sound } = profile
      const settings = JSON.stringify({ name, model, music, effects, song, sound })
      if (action === 'register') {
        if (current) return send(409)
        if (now >= windowEnd) { windowEnd = now + 60000; registrations = 0 }
        if (++registrations > 60) return send(429)
        code = secret()
        driver = digest(code)
        db.prepare('INSERT INTO drivers VALUES (?,?)').run(driver, settings)
      } else {
        if (!driver) return send(401)
        db.prepare('UPDATE drivers SET settings=? WHERE id=?').run(settings, driver)
      }
    } else if (action === 'login') {
      if (typeof input.code !== 'string' || !/^[\w-]{32}$/.test(input.code)) return send(401)
      driver = digest(input.code)
    } else if (action !== 'read') return send(400)
    const settings = driver && db.prepare('SELECT settings FROM drivers WHERE id=?').get(driver)?.settings
    if (typeof settings !== 'string') return action === 'read' ? send(200, { profile: null }) : send(401)
    if (action === 'register' || action === 'login') {
      const token = secret()
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now, session)
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), driver!, now + lifetime * 1000)
      cookie(token)
    }
    send(200, { profile: JSON.parse(settings), code })
  }
  return (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url !== '/api/profile') return next()
    void handle(req, res).catch(() => res.writeHead(503).end())
  }
}
