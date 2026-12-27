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
import { runner } from './motion.ts'
import { makeDriver } from './driver.ts'
import { walkScene, chaseCamera } from './walk.ts'
import { block, bookRecovery, foot, mission, pip, besidePip } from './mission.ts'
import { chestHint, guide, medals, onChest } from './chest.ts'
import { trophyShelf } from './shelf.ts'
import { marshal } from './pip.ts'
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
  const [showPip,showShelf] = await Promise.all([marshal(app,stage,driver),trophyShelf(app,stage)])
  const saveKey = 'ledge-nursery-cup-v1'
  let saved = ''
  try { saved = localStorage.getItem(saveKey) ?? '' } catch { /* Session only. */ }
  const chapter = mission(saved)
  function save() {
    const next = chapter.serialize()
    if (next===saved) return
    saved = next
    try { localStorage.setItem(saveKey,next) } catch { /* Still retained in memory. */ }
  }
  let event = nurserySprint()
  let walker = runner(!!chapter.best), p = walker.p
  let trip: 'grid' | 'out' | 'back' = 'grid'
  const chestButton = ui('chest')
  let departed = false
  const arrow = ui('arrow')
  arrow.onclick = () => {
    if (launch===undefined && trip!=='grid') direct(trip==='back')
  }
  function direct(back:boolean) {
    const next = guide(p,back)
    input.yaw = Math.atan2(p.x-next.x,p.z-next.z)
    input.pitch = .32
  }
  chestButton.onclick = () => {
    if (!chapter.best || launch!==undefined) return
    if (onChest(p)) {
      if (chapter.display(p)) {
        save()
        input.yaw = Math.PI/2
        input.pitch = .2
        return
      }
      trip = 'back'
    } else {
      departed = false
      trip = 'out'
    }
    direct(trip==='back')
  }
  const recoverBook = bookRecovery()
  function reposition() {
    Object.assign(p,chapter.flag==='missing' ? foot : chapter.flag==='carried' ? block : besidePip)
    input.yaw = chapter.flag==='carried' ? -Math.PI/2 : 0
    input.pitch = .37
  }
  let rewardUntil = 0
  const follow = officeFollower(), view = { ...grid }, camera = chaseCamera()
  const input = controls(canvas, () => { if (launch === undefined) walker.jump() })
  let time = 0, last = performance.now(), launch: number | undefined, finished = false
  reposition()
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
  function returnToPip() {
    stopDriving()
    buttons.clear()
    stick.clear()
    input.resumeWalking()
    input.yaw = 0
    input.pitch = .37
    trip = 'grid'
    walker = runner(!!chapter.best)
    p = walker.p
    Object.assign(p,besidePip)
    event = nurserySprint()
    Object.assign(view,grid)
    launch = undefined
    previous = 4
    shownY = 0
    count.textContent = ''
    ui('retry').hidden = ui('driving').hidden = steering.hidden = ui('leave').hidden = true
    ui('walking').hidden = ui('reset').hidden = false
    ui('reset').textContent = 'Reposition'
    driver.root.enabled = stage.enabled = true
    if (finished) {
      finished = false
      last = performance.now()
      requestAnimationFrame(frame)
    }
  }
  ui('leave').onclick = returnToPip
  const join = () => {
    if (finished) { returnToPip(); return }
    if (launch!==undefined || time<rewardUntil || trip!=='grid') return
    const action = chapter.press(p)
    if (action==='locked') return
    if (action==='reward') {
      rewardUntil = time+1.5
      race.hidden = true
      save()
      return
    }
    chestButton.hidden = true
    launch = time
    driver.root.enabled = false
    ui('leave').hidden = false
    race.hidden = true
    input.stopWalking()
    ui('walking').hidden = true
    ui('driving').hidden = steering.hidden = false
    ui('reset').textContent = 'Recover'
    tip.textContent = 'Nursery sprint · 1 lap · White coupe'
  }
  race.onclick = join
  ui('retry').onclick = () => {
    if (!finished) return
    returnToPip()
    join()
  }
  ui('reset').textContent = 'Reposition'
  ui('reset').onclick = () => {
    if (launch === undefined) {
      trip = 'grid'
      walker = runner(!!chapter.best)
      p = walker.p
      reposition()
    } else if (time-launch>4.25) event.drivers[0].recover()
  }
  window.addEventListener('keydown', e => {
    if (e.repeat || e.target instanceof HTMLButtonElement && e.code==='Enter') return
    if (e.code==='Enter') join()
    if (e.code==='KeyT' && !chestButton.hidden) chestButton.click()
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
      if (chapter.flag==='missing') recoverBook(p)
      shownY = p.grounded ? shownY+(p.y-shownY)*(1-Math.exp(-dt*26)) : p.y
      driver.root.setLocalPosition(p.x,shownY,p.z)
      driver.pose(dt,distance,heading,p.grounded,p.vy,time)
      const mask = collect(p,time,chapter.stars)
      const before = chapter.flag, starsBefore = chapter.stars
      chapter.collect(p,mask)
      if (mask!==starsBefore || before!==chapter.flag) save()
      ui('stars').textContent = '★ '+mask.toString(2).replaceAll('0','').length+' / 3'
      const action = chapter.action(p)
      race.hidden = !action || time<rewardUntil
      race.textContent = action
      const low = p.y<.44 && p.grounded
      const seeking = chapter.flag==='missing'
      const offRoute = low && Math.hypot(p.x-foot.x,p.z-foot.z)>1.5
      const crossing = chapter.flag==='carried' && p.x < -4
      const target = seeking ? (offRoute ? foot : block) :
        chapter.flag==='returned' ? besidePip : crossing ? { x:-2,z:.15 } : pip
      arrow.hidden = !!action || time<rewardUntil
      const angle = Math.atan2(target.x-p.x,p.z-target.z)+input.yaw
      arrow.style.transform = 'rotate('+angle+'rad)'
      tip.textContent = time<rewardUntil ? 'Pip  “You found it! That stripe is yours.”' :
        seeking ? (offRoute ?
          'Race locked · Follow the arrow to the low book' :
          p.y>2 ? 'Jump onto the pink block for the flag' :
          p.y>1.4 ? 'Jump forward to the tall book' :
          'Pip  “My flag’s on the pink block! Climb the books.”') :
        chapter.flag==='carried' ? (action ? 'Pip  “My flag! Pass it here.”' :
          crossing ? 'Flag found! Jump across the blocks towards Pip' : 'Bring the flag to Pip beside the cars') :
        !action ? 'Race unlocked · Return to the grid' :
        chapter.best ? 'Pip’s race card · Best '+['','1st','2nd','3rd'][chapter.best]+' · Nursery sprint' :
        'Chequered stripe earned · Race unlocked'
      if (chapter.best) {
        const here = onChest(p)
        if (trip==='out' && !action) departed=true
        const arrived = (trip==='back' || trip==='out' && departed) && !!action
        if (arrived) {
          trip='grid'
          input.yaw=0
        }
        if (trip==='grid' && (p.x < -14 || !chapter.trophy && p.z>1)) {
          trip='out'
          departed=true
        }
        const showPath = trip!=='grid'
        arrow.toggleAttribute('disabled', !showPath)
        const needsCup = chapter.best!==chapter.trophy
        ui('reset').textContent = showPath ? 'Back to Pip' : 'Reposition'
        chestButton.hidden = !(here && trip!=='back' || action && !showPath)
        chestButton.textContent = here ? (needsCup ? 'Place '+medals[chapter.best].toLowerCase()+' cup' : 'Walk back') : 'Toy chest'
        if (showPath) {
          const back = trip==='back'
          const next = guide(p,back)
          arrow.hidden = here && !back
          arrow.style.transform = 'rotate('+(Math.atan2(next.x-p.x,p.z-next.z)+input.yaw)+'rad)'
          race.hidden = true
          tip.textContent = here && !back ?
            (needsCup ? 'Your place on the shelf · '+medals[chapter.best] : medals[chapter.trophy]+' cup on display · Nursery sprint') :
            chestHint(p,back)
        } else if (action && needsCup) {
          tip.textContent = 'Pip  “Take your '+medals[chapter.best].toLowerCase()+' cup to the toy chest!”'
        }
      }
    } else {
      ui('arrow').hidden = true
      stage.enabled = age<1.25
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
          const place = event.order.indexOf(0)+1
          chapter.finish(place)
          save()
          count.textContent = ['','1st','2nd','3rd'][place]
          ui('retry').hidden = false
          ui('leave').hidden = true
          tip.textContent = (place===1 ? 'Gold stamp' : 'Race card stamped')+' · '+event.elapsed.toFixed(2)+' s'
          ui('reset').hidden = ui('driving').hidden = steering.hidden = true
          race.textContent = 'Back to Nursery'
          race.hidden = false
        }
      }
    }
    showShelf(age<0 && !!chapter.best,chapter.trophy,time)
    showPip(chapter,time,age)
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
