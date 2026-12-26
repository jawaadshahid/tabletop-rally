import { createHash, randomBytes } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { parseDriverName } from '../src/room-protocol.ts'
import { refreshSong, validMix } from '../src/preferences.ts'
import { isCarIndex } from '../src/car-bounds.ts'

const digest = (key: string) => createHash('sha256').update(key).digest('hex')
const secret = () => randomBytes(24).toString('base64url')
const lifetime = 90 * 86400

const day = 86400000
const retention = 180 * day

export function profilePath(env: NodeJS.ProcessEnv) {
  return env.RALLY_PROFILE_DB?.trim() || (env.RENDER === 'true' ? 'browser' : join(homedir(), '.rally-profiles.sqlite'))
}

function openStore(path: string, now: number) {
  const store = new DatabaseSync(path)
  try {
    store.exec(`PRAGMA secure_delete=ON;
      CREATE TABLE IF NOT EXISTS drivers (id TEXT PRIMARY KEY, settings TEXT NOT NULL, lastUsed INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, driver TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS sessions_driver ON sessions(driver);`)
    // Existing profiles predate inactivity tracking. Give them a full retention window.
    if (!store.prepare("SELECT 1 FROM pragma_table_info('drivers') WHERE name='lastUsed'").get()) {
      store.exec('BEGIN; ALTER TABLE drivers ADD COLUMN lastUsed INTEGER NOT NULL DEFAULT 0')
      store.prepare('UPDATE drivers SET lastUsed=?').run(now)
      store.exec('COMMIT')
    }
    store.exec(`CREATE TRIGGER IF NOT EXISTS revoke_sessions AFTER DELETE ON drivers
      BEGIN DELETE FROM sessions WHERE driver=OLD.id; END;`)
    return store
  } catch (err) {
    store.close()
    throw err
  }
}

// Keep both the database and its journal outside Vite's public project root.
export function profiles(path = profilePath(process.env), clock = Date.now) {
  let db: DatabaseSync | undefined
  const notice = {
    operator: process.env.RALLY_PRIVACY_OPERATOR, contact: process.env.RALLY_PRIVACY_EMAIL,
    render: process.env.RENDER === 'true',
  }
  let nextCleanup = 0
  function cleanup(now: number) {
    if (path === 'browser' || now < nextCleanup) return
    if (!db && !existsSync(path)) return
    db ??= openStore(path, now)
    db.prepare('DELETE FROM sessions WHERE expires<=?').run(now)
    db.prepare('DELETE FROM drivers WHERE lastUsed<=?').run(now - retention)
    nextCleanup = now + day
  }
  function sweep() {
    try { cleanup(clock()) } catch { console.warn('Profile cleanup unavailable. Check database permissions.') }
  }
  sweep()
  const timer = path === 'browser' ? undefined : setInterval(sweep, day).unref()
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
    if (path === 'browser') {
      return action === 'read' ? send(200, { browser: true, notice }) : send(403)
    }
    const now = clock()
    if (action === 'read' && !req.headers.cookie?.includes('rallySession=')) return send(200, { profile: null, notice })
    db ??= openStore(path, now)
    cleanup(now)
    if (action === 'logout') {
      db.prepare('DELETE FROM sessions WHERE token=?').run(session)
      cookie('')
      return send(200)
    }
    const current = db.prepare('SELECT driver FROM sessions WHERE token=? AND expires>?').get(session, now)?.driver
    // Bind changes to the session that opened this tab, even if a different
    // driver has since signed in through another tab.
    const tag = digest('profile-tab:' + session)
    if (action === 'delete' || action === 'save') {
      if (!current) return send(401)
      if (input.tag !== tag) return send(409)
    }
    if (action === 'delete' && current) {
      db.prepare('DELETE FROM drivers WHERE id=?').run(current)
      cookie('')
      return send(200)
    }
    let driver = current, code
    if (action === 'register' || action === 'save') {
      const name = parseDriverName(profile?.name)
      if (!name || !validMix(refreshSong(profile)) || !('model' in profile) || !isCarIndex(profile.model)) return send(400)
      const { model, music, effects, song, sound } = refreshSong(profile)
      const settings = JSON.stringify({ name, model, music, effects, song, sound })
      if (action === 'register') {
        if (current) return send(409)
        if (now >= windowEnd) { windowEnd = now + 60000; registrations = 0 }
        if (++registrations > 60) return send(429)
        code = secret()
        driver = digest(code)
        db.prepare('INSERT INTO drivers (id,settings,lastUsed) VALUES (?,?,?)').run(driver, settings, now)
      } else {
        if (!driver) return send(401)
        db.prepare('UPDATE drivers SET settings=? WHERE id=?').run(settings, driver)
      }
    } else if (action === 'login') {
      if (typeof input.code !== 'string' || !/^[\w-]{32}$/.test(input.code)) return send(401)
      driver = digest(input.code)
    } else if (action !== 'read') return send(400)
    const row = driver && db.prepare('SELECT settings,lastUsed FROM drivers WHERE id=?').get(driver)
    if (row && driver && Number(row.lastUsed) <= now - retention) {
      db.prepare('DELETE FROM drivers WHERE id=?').run(driver)
      return send(401)
    }
    const settings = row && row.settings
    if (typeof settings !== 'string') return action === 'read' ? send(200, { profile: null, notice }) : send(401)
    if (driver && row && now - Number(row.lastUsed) >= 1000) {
      db.prepare('UPDATE drivers SET lastUsed=? WHERE id=?').run(now, driver)
    }
    let responseTag = tag
    if (action === 'register' || action === 'login') {
      const token = secret()
      db.prepare('DELETE FROM sessions WHERE expires<=? OR token=?').run(now, session)
      db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(digest(token), driver!, now + lifetime * 1000)
      responseTag = digest('profile-tab:' + digest(token))
      cookie(token)
    }
    send(200, { profile: refreshSong(JSON.parse(settings)), code, tag: responseTag, notice })
  }
  const middleware = (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (req.url !== '/api/profile') return next()
    void handle(req, res).catch(() => res.writeHead(503).end())
  }
  return Object.assign(middleware, { close() { clearInterval(timer); db?.close() } })
}
