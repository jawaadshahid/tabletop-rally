import assert from 'node:assert/strict'
import test from 'node:test'
import { deskCameraDistance, deskSharedView, trackFov } from '../src/desk-drop-camera.ts'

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

test('fullscreen elimination fits the same race boundary on phones, desktops and tablets', () => {
  assert.equal(deskSharedView.width, 760, 'retain the existing horizontal span')
  assert.equal(deskSharedView.height, deskSharedView.width, 'the race boundary is square')
  for (const [w, h] of [[760, 760], [667, 280], [280, 667], [1280, 720], [720, 1280], [1024, 768], [768, 1024], [390, 844], [844, 390]]) {
    const scale = h / visibleHeight(w, h, true)
    assert.ok(Math.abs(scale - Math.min(w, h) / 760) < 1e-6, 'same world span per square boundary in either orientation')
    const width = deskSharedView.width * scale
    const height = deskSharedView.height * scale
    assert.ok(Math.abs(width - height) < 1e-6)
    assert.ok(width <= w + 1e-6 && height <= h + 1e-6)
    assert.ok(Math.abs(width - w) < 1e-6 || Math.abs(height - h) < 1e-6)
  }
})
