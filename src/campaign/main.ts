import { garageCars } from '../garage/cars.ts'
import { garageWorld } from '../garage/garage-physics.ts'
import { nursery } from '../nursery/nursery-course.ts'
import { nurseryHazards } from '../nursery/hazards.ts'
import { nurseryBetween } from '../nursery/nursery-motion.ts'
import { nurseryRenderer } from '../nursery/nursery-render.ts'
import { officeFollower } from '../office/office-camera.ts'
import { countdownAudio, driveAudio, enableAudio, setMap, stopDriving } from '../audio.ts'
import { initialMix } from '../preferences.ts'
import { bindDriveStick, savedSteering, saveSteering } from '../drive-stick.ts'
import { bindDrivingButtons } from '../driving-buttons.ts'
import type { Controls } from '../driving.ts'
import { controls } from './input.ts'
import { atGate, runner } from './motion.ts'
import { makeDriver } from './driver.ts'
import { walkScene, chaseCamera } from './walk.ts'
import { nurserySprint } from './event.ts'

const ui = (id:string) => document.getElementById(id)!
const tip = ui('tip'), race = ui('race'), count = ui('count')
const canvas = document.querySelector('canvas')!
const grid = { ...nursery.track.start, z: 0 }

async function start() {
  setMap('nursery')
  enableAudio(initialMix)
  const world = garageWorld(nursery.track), hazards = nurseryHazards(nursery.hazards)
  const models = [garageCars[0],garageCars[1],garageCars[2]]
  const { app, draw } = await nurseryRenderer(canvas,models,{world,hazards})
  const { stage, collect } = walkScene(app)
  const driver = await makeDriver(stage,app)
  const event = nurserySprint()
  const walker = runner(), p = walker.p
  const follow = officeFollower(), view = { ...grid }, camera = chaseCamera()
  const input = controls(canvas, () => { if (launch === undefined) walker.jump() })
  let time = 0, last = performance.now(), launch: number | undefined, finished = false
  const buttons = bindDrivingButtons()
  const stick = bindDriveStick(document.querySelector<HTMLElement>('[data-drive-stick]')!)
  const steering = ui('steering')
  let stickOn = savedSteering() === 'stick'
  function showSteering() {
    ui('driving').classList.toggle('stick-steering',stickOn)
    steering.textContent = stickOn ? 'Stick' : 'Bar'
    steering.setAttribute('aria-label',stickOn ? 'Switch to steering bar' : 'Switch to steering stick')
  }
  steering.onclick = () => {
    buttons.clear()
    stick.clear()
    stickOn = !stickOn
    saveSteering(stickOn ? 'stick' : 'bar')
    showSteering()
  }
  showSteering()
  let previous = 4, shownY = 0
  const join = () => {
    if (finished) { location.reload(); return }
    if (!atGate(p) || launch !== undefined) return
    launch = time
    stage.enabled = false
    race.hidden = true
    input.stopWalking()
    ui('walking').hidden = true
    ui('driving').hidden = steering.hidden = false
    ui('reset').textContent = 'Recover'
    tip.textContent = 'Nursery sprint · 1 lap · White coupe'
  }
  race.onclick = join
  ui('reset').onclick = () => {
    if (launch === undefined || finished) location.reload()
    else if (time-launch>4.25) event.drivers[0].recover()
  }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.target instanceof HTMLButtonElement && e.code==='Enter') return
    if (e.code==='Enter') join()
    if (e.code==='KeyR' && launch !== undefined && !finished) ui('reset').click()
  })
  const key = (a:string,b:string) => Number(input.keys.has(a) || input.keys.has(b))
  function frame(now:number) {
    const dt = Math.min(.08,(now-last)/1000)
    last = now
    time += dt
    const dx = input.x + key('KeyD','ArrowRight')-key('KeyA','ArrowLeft')
    const dz = input.z + key('KeyS','ArrowDown')-key('KeyW','ArrowUp')
    const age = launch === undefined ? -1 : time-launch
    const player = event.drivers[0]
    if (age<0) {
      const c = Math.cos(input.yaw), s = Math.sin(input.yaw)
      const { distance, heading } = walker.step(dx*c+dz*s,dz*c-dx*s,dt)
      shownY = p.grounded ? shownY+(p.y-shownY)*(1-Math.exp(-dt*26)) : p.y
      driver.root.setLocalPosition(p.x,shownY,p.z)
      driver.pose(dt,distance,heading,p.grounded,p.vy,time)
      const found = collect(p,time)
      ui('stars').textContent = '★ '+found+' / 3'
      race.hidden = !atGate(p)
      tip.textContent = !race.hidden ? 'White coupe · Two rivals' :
        time<5 ? 'Run to the cars · Swipe to look' :
        p.z < -6 ? 'Turn back towards the grid' :
        found===3 ? 'All stars found! Head to the cars' :
        p.x < -4 ? 'Jump from the books to the pink block' : 'Reach the cars · Bonus stars on the left'
    } else {
      const left = Math.max(0, Math.ceil(4.25-age))
      if (left !== previous) { countdownAudio(left===0); previous=left }
      count.textContent = age<1.25 ? '' : left ? String(left) : age<5 ? 'GO!' : ''
      ui('stars').textContent = event.elapsed.toFixed(1)+' s'
      const controls: Controls = {
        left: !!key('KeyA','ArrowLeft'), right: !!key('KeyD','ArrowRight'),
        gas: !!key('KeyW','ArrowUp'), brake: !!key('KeyS','ArrowDown'), boost: input.keys.has('ShiftLeft'),
      }
      buttons.apply(controls,!left)
      if (stickOn) stick.apply(controls,player.car,!left)
      if (!left) {
        event.advance(dt,controls)
        buttons.meter(player.car.charge)
        follow(view,player.car,dt*1000)
        driveAudio(world,player.car,models[0].engine,controls,dt*1000)
        tip.textContent = player.missed ? 'Missed '+player.missed : navigator.maxTouchPoints ? 'Lap 1 / 1' : 'Lap 1 / 1 · WASD · Shift to boost · R to recover'
        if (event.order.includes(0)) {
          finished = true
          stopDriving()
          count.textContent = ['1st','2nd','3rd'][event.order.indexOf(0)]
          tip.textContent = 'Nursery sprint · '+event.elapsed.toFixed(2)+' s'
          ui('reset').hidden = ui('driving').hidden = steering.hidden = true
          race.textContent = 'Back to Nursery'
          race.hidden = false
        }
      }
    }
    const motion = event.race.garageState().nursery!
    const { clock, rides } = nurseryBetween(motion)
    hazards.show(clock)
    const changes = new Map(event.race.propChanges().map(row=>[row[0],row]))
    const props = nursery.track.loose.map(({name,x,y,z,heading},i) => {
      const row = changes.get(i)
      return {name,x:row?.[1]??x,y:row?.[2]??y,z0:row?.[3]??z,heading:row?.[4]??heading,fallen:row?.length===1}
    })
    const blend = Math.max(0,Math.min(1,age/1.25))
    draw(view,event.cars.map((car,i)=>event.order.includes(i) && i!==0 ? undefined : {...car,ride:rides[i]}),props,{
      mine:0, beforeRender: node => camera(node,p,input.yaw,input.pitch,dt,blend*blend*(3-2*blend)),
    })
    if (!finished) requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
ui('reset').onclick = () => location.reload()
start().catch(error => {
  tip.textContent = 'Could not load the Nursery. Check WebGL 2 and tap Restart.'
  console.error(error)
})
