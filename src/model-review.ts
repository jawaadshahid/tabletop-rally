import { cameraPitch } from './isometric.ts'
import { previewAsset, workshopAssets } from '../art/workshop-models.mjs'
import './model-review.css'

export function openModelReview(pageUrl: URL) {
  const dialog = document.createElement('dialog')
  dialog.className = 'model-review'
  dialog.setAttribute('aria-labelledby', 'model-review-title')
  dialog.innerHTML = `
    <header><h1 id="model-review-title">Model review</h1><a>Back to game</a></header>
    <label>Model <select></select></label>
    <div class="model-review-stage"></div>
    <label>Rotation <input type="range" min="0" max="360" value="45"></label>
    <label>Elevation <input type="range" min="5" max="85" value="${Math.round(cameraPitch * 180 / Math.PI)}"></label>
  `
  const exitUrl = new URL(pageUrl)
  exitUrl.searchParams.delete('modelReview')
  dialog.querySelector('a')!.href = exitUrl.href
  dialog.addEventListener('cancel', event => {
    event.preventDefault()
    location.assign(exitUrl)
  })
  const picker = dialog.querySelector('select')!
  picker.append(...workshopAssets.map(({ id, label }) => new Option(label, id)))
  const stage = dialog.querySelector<HTMLElement>('.model-review-stage')!
  const [rotation, tilt] = dialog.querySelectorAll('input')
  let frame = 0
  function redraw() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      const canvas = previewAsset(picker.value, rotation.valueAsNumber * Math.PI / 180, tilt.valueAsNumber * Math.PI / 180)
      canvas.setAttribute('aria-label', picker.selectedOptions[0].text)
      stage.replaceChildren(canvas)
    })
  }
  picker.addEventListener('change', redraw)
  rotation.addEventListener('input', redraw)
  tilt.addEventListener('input', redraw)

  let drag: { id: number; x: number; y: number; rotation: number; tilt: number } | undefined
  stage.addEventListener('pointerdown', event => {
    if (drag || event.button !== 0) return
    stage.setPointerCapture(event.pointerId)
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, rotation: rotation.valueAsNumber, tilt: tilt.valueAsNumber }
  })
  stage.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return
    const degrees = drag.rotation + (event.clientX - drag.x) * 1.2
    rotation.valueAsNumber = ((degrees % 360) + 360) % 360
    tilt.valueAsNumber = Math.max(5, Math.min(85, drag.tilt + (event.clientY - drag.y) * .4))
    redraw()
  })
  stage.addEventListener('lostpointercapture', event => {
    if (drag?.id === event.pointerId) drag = undefined
  })
  document.body.append(dialog)
  dialog.showModal()
  redraw()
}
