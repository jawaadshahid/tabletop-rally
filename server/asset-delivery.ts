import { createHash } from 'node:crypto'

// Exact release objects only. A new build with different names or bytes stays local.
export function deliveryKey(name: string, bytes: Buffer) {
  if (!/^[\w.-]+-[\w-]{8,}\.(?:glb|webp)$/.test(name)) return
  const digest = createHash('sha256').update(bytes).digest('hex')
  return digest + '/' + name
}

export const assetOrigin = 'https://assets.ledgegp.com'

export function deliveryUrl(name: string, bytes: Buffer, approved: Set<string>) {
  if (!approved.size) return
  const key = deliveryKey(name, bytes)
  if (key && approved.has(key)) return assetOrigin + '/' + key
}
