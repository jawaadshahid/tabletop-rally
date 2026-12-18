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

test('landscape, victory zoom and shared elimination retain their original spans', () => {
  for (const [w, h] of [[800, 360], [1280, 720], [1024, 768]]) {
    assert.ok(Math.abs(visibleHeight(w, h) * w / h - 910) < 1e-6)
    assert.ok(Math.abs(visibleHeight(w, h, false, 2) * w / h - 455) < 1e-6)
    assert.ok(Math.abs(visibleHeight(w, h, true) - deskSharedView.height) < 1e-6)
  }
})
