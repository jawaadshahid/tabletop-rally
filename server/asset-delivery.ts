import { createHash } from 'node:crypto'

// Explicit public build formats. Never infer eligibility from the server's other routes.
export const deliveryTypes: Readonly<Record<string, string>> = {
  '.glb': 'model/gltf-binary',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.m4a': 'audio/mp4',
  '.bin': 'application/octet-stream',
}

// Exact release objects only. A new build with different names or bytes stays local.
export function deliveryKey(name: string, bytes: Buffer) {
  const match = /^[\w.-]+-[\w-]{8,}(\.[a-z0-9]+)$/.exec(name)
  if (!match || !Object.hasOwn(deliveryTypes, match[1])) return
  const digest = createHash('sha256').update(bytes).digest('hex')
  return digest + '/' + name
}

export const assetOrigin = 'https://assets.ledgegp.com'

export function deliveryUrl(name: string, bytes: Buffer, approved: Set<string>) {
  if (!approved.size) return
  const key = deliveryKey(name, bytes)
  if (key && approved.has(key)) return assetOrigin + '/' + key
}

export const releasePath = '_ledge/release.json'

// The public release index only contains fingerprints, never a directory of audio URLs.
export function fingerprint(key: string) {
  return createHash('sha256').update(key).digest('hex')
}

export function approvedRelease(data: unknown, commit: string): Set<string> {
  if (!data || typeof data !== 'object' || !/^[a-f0-9]{40}$/.test(commit)) return new Set()
  const release = data as { version?: number; current?: { commit: string; ids: string[] } }
  const current = release.current
  if (release.version !== 1 || !current || current.commit !== commit || !Array.isArray(current.ids)) return new Set()
  return new Set(current.ids.filter(id => typeof id === 'string' && /^[a-f0-9]{64}$/.test(id)))
}
