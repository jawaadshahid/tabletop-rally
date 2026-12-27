export function controls(canvas: HTMLCanvasElement, jump: () => void) {
  const pad = document.querySelector<HTMLElement>('#pad')!
  const stick = document.querySelector<HTMLElement>('#stick')!
  const keys = new Set<string>()
  const input = { x: 0, z: 0, yaw: 0, pitch: .37, keys, gas: false, brake: false }
  let steering = -1, looking = -1, x = 0, y = 0
  function steer(e: PointerEvent) {
    if (e.pointerId !== steering) return
    const rect = pad.getBoundingClientRect()
    const dx = e.clientX - rect.left - rect.width / 2
    const dy = e.clientY - rect.top - rect.height / 2
    const scale = Math.max(34, Math.hypot(dx, dy))
    input.x = dx / scale
    input.z = dy / scale
    stick.style.transform = `translate(${input.x * 34}px,${input.z * 34}px)`
  }
  pad.onpointerdown = e => {
    steering = e.pointerId
    pad.setPointerCapture(steering)
    steer(e)
  }
  pad.onpointermove = steer
  function release() {
    steering = -1
    input.x = input.z = 0
    stick.style.transform = ''
  }
  pad.onlostpointercapture = e => { if (e.pointerId === steering) release() }
  canvas.onpointerdown = e => {
    looking = e.pointerId
    canvas.setPointerCapture(looking)
    x = e.clientX
    y = e.clientY
  }
  canvas.onpointermove = e => {
    if (e.pointerId !== looking) return
    input.yaw -= (e.clientX - x) * .008
    input.pitch = Math.max(.2, Math.min(1, input.pitch + (e.clientY - y) * .006))
    x = e.clientX
    y = e.clientY
  }
  canvas.onlostpointercapture = e => { if (e.pointerId === looking) looking = -1 }
  document.querySelector<HTMLElement>('#jump')!.onpointerdown = jump
  for (const pedal of ['gas','brake'] as const) {
    const button = document.querySelector<HTMLElement>('#'+pedal)!
    button.onpointerdown = e => {
      button.setPointerCapture(e.pointerId)
      input[pedal] = true
    }
    button.onlostpointercapture = () => { input[pedal] = false }
  }
  window.onkeydown = e => {
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) jump()
    }
    keys.add(e.code)
  }
  window.onkeyup = e => keys.delete(e.code)
  window.onblur = () => { input.gas = input.brake = false; keys.clear(); release(); looking = -1 }
  return input
}
