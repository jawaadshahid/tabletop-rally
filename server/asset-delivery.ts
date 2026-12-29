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
