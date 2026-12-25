/** The middle of the road as an SVG outline, seen from straight above. */
export function courseOutline({ points }: { points: readonly { x: number; y: number }[] }) {
  const xs = points.map(p => p.x), ys = points.map(p => p.y)
  const left = Math.min(...xs), top = Math.min(...ys)
  const wide = Math.max(...xs) - left, tall = Math.max(...ys) - top
  const scale = 100 / Math.max(wide, tall)
  const d = 'M' + points.map(p => ((p.x - left) * scale).toFixed(1) + ' ' + ((p.y - top) * scale).toFixed(1)).join('L') + 'Z'
  return `<svg class="outline" viewBox="-5 -5 ${(wide * scale + 10).toFixed(1)} ${(tall * scale + 10).toFixed(1)}" aria-hidden="true"><path d="${d}"/><path d="${d}"/></svg>`
}
