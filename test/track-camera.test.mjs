import assert from 'node:assert/strict'
import test from 'node:test'
import { deskCameraDistance, deskSharedView, fitSharedView, negotiateSharedView, parseViewport, trackFov } from '../src/desk-drop-camera.ts'

function visibleHeight(width, height, shared = false, zoom = 1) {
  const angle = trackFov(width, height, shared, zoom)
  return 2 * deskCameraDistance * Math.tan(angle * Math.PI / 360)
}

test('portrait cameras keep the original Desk Drop zoom on tall phones', () => {
  for (const [w, h] of [[360, 618], [360, 800], [608, 1043]]) {
    assert.ok(Math.abs(visibleHeight(w, h) - 650 / .75) < 1e-6)
  }
})

test('landscape and victory zoom retain their original spans', () => {
  for (const [w, h] of [[800, 360], [1280, 720], [1024, 768]]) {
    assert.ok(Math.abs(visibleHeight(w, h) * w / h - 910) < 1e-6)
    assert.ok(Math.abs(visibleHeight(w, h, false, 2) * w / h - 455) < 1e-6)
  }
})

const area = deskSharedView.width * deskSharedView.height
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} != ${expected}`)
const viewport = (width, height) => ({ width, height })

test('same-orientation rooms adapt to the actual viewport, with constant race area', () => {
  for (const [width, height] of [[844, 280], [280, 844], [1280, 720], [390, 844], [760, 760]]) {
    const view = negotiateSharedView([viewport(width, height), viewport(width, height)])
    near(view.width * view.height, area)
    near(view.width / view.height, Math.max(1 / 3, Math.min(3, width / height)))
  }
  assert.deepEqual(negotiateSharedView([]), deskSharedView)
  assert.deepEqual(negotiateSharedView([undefined, undefined]), deskSharedView)
  assert.deepEqual(negotiateSharedView([viewport(280, 840), undefined]), deskSharedView)
})

test('mixed devices balance the worst viewport rather than favour the host or majority', () => {
  const wide = viewport(840, 280), tall = viewport(280, 840), tablet = viewport(1024, 768)
  const view = negotiateSharedView([wide, tablet, tablet, tall])
  near(view.width, 570)
  near(view.height, 570)
  assert.deepEqual(negotiateSharedView([tall, tablet, tablet, wide]), view)
  const landscape = negotiateSharedView([wide, viewport(1280, 720)])
  near(landscape.width / landscape.height, Math.sqrt(3 * 16 / 9))
  const fill = (w, h) => {
    const fitted = fitSharedView(w, h, landscape)
    return fitted.width * fitted.height / (w * h)
  }
  near(fill(840, 280), fill(1280, 720))
})

test('invalid viewport reports are ignored and extreme ratios remain bounded', () => {
  for (const invalid of [null, {}, [], { width: 0, height: 500 }, { width: 100, height: Infinity },
    { width: '800', height: 400 }, { width: 100, height: 1 }, { width: 1000000, height: 100 }]) {
    assert.equal(parseViewport(invalid), undefined)
  }
  assert.deepEqual(parseViewport({ width: 667, height: 280, extra: true }), viewport(667, 280))
  near(negotiateSharedView([viewport(30000, 64)]).width / negotiateSharedView([viewport(30000, 64)]).height, 3)
  near(negotiateSharedView([viewport(64, 30000)]).width / negotiateSharedView([viewport(64, 30000)]).height, 1 / 3)
})

test('fullscreen elimination projection agrees with the overlay in every orientation', () => {
  for (const view of [deskSharedView, negotiateSharedView([viewport(840, 280)]),
    negotiateSharedView([viewport(280, 840)]), negotiateSharedView([viewport(840, 280), viewport(280, 840)])]) {
    for (const [w, h] of [[760, 760], [667, 280], [280, 667], [1280, 720], [720, 1280], [1024, 768], [390, 844], [844, 390]]) {
      const scale = h / visibleHeight(w, h, view)
      const fitted = fitSharedView(w, h, view)
      near(fitted.width, view.width * scale)
      near(fitted.height, view.height * scale)
      assert.ok(fitted.width <= w + 1e-6 && fitted.height <= h + 1e-6)
      assert.ok(Math.abs(fitted.width - w) < 1e-6 || Math.abs(fitted.height - h) < 1e-6)
    }
  }
})
