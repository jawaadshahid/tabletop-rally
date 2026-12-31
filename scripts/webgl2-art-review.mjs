// Optional, isolated development-browser evidence. No runtime dependency or production changes.
// Uses the runner's matched Chrome/ChromeDriver via the W3C WebDriver HTTP protocol.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const suite = process.env.ART_REVIEW_SUITE || 'all'
if (!['all', 'reference', 'loft', 'custom', 'scenes-up', 'scenes-down'].includes(suite)) throw Error('ART_REVIEW_SUITE must be all, reference, loft, custom, scenes-up or scenes-down')
const out = resolve(process.env.ART_REVIEW_OUT || 'art-review-output')
mkdirSync(out, { recursive: true })
const origin = 'http://127.0.0.1:4173'
const driverUrl = 'http://127.0.0.1:9515'
const viewport = { width: 960, height: 540, deviceScaleFactor: 1, mobile: false }
const report = { commit: process.env.GITHUB_SHA || 'local', suite, viewport, browser: null, backend: null, status: 'blocked', scenes: [], errors: [] }

const children = []
function start(command, args, name) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
  children.push(child)
  child.stdout.on('data', data => process.stdout.write(data))
  child.stderr.on('data', data => process.stderr.write(data))
  child.on('error', error => {
    report.errors.push(name + ': ' + error.message)
    console.error(name, error.message)
  })
  return child
}
async function waitFor(label, fn, timeout = 75_000, interval = 250) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    try { last = await fn(); if (last) return last } catch (error) { last = error.message }
    await delay(interval)
  }
  throw Error(label + ' timed out' + (last ? ': ' + last : ''))
}
async function request(path, method = 'GET', body) {
  const response = await fetch(driverUrl + path, {
    method, headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(60_000),
  })
  const result = await response.json()
  if (!response.ok || result.value?.error) throw Error(result.value?.message || 'WebDriver ' + response.status)
  return result.value
}
let session
const call = (path, method, body) => request('/session/' + session + path, method, body)
const js = (script, ...args) => call('/execute/sync', 'POST', { script, args })
const cdp = (cmd, params = {}) => call('/goog/cdp/execute', 'POST', { cmd, params })

// Count actual draw calls, without changing the game or enabling privileged debug controls.
// Rendering is observed only on this disposable, trusted-localhost browser.
const probe = `
(() => {
  const counts = new WeakMap();
  const proto = WebGL2RenderingContext.prototype;
  for (const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','drawRangeElements']) {
    const original = proto[name];
    if (typeof original !== 'function') continue;
    proto[name] = function (...args) {
      const result = original.apply(this, args);
      counts.set(this.canvas, (counts.get(this.canvas) || 0) + 1);
      return result;
    };
  }
  Object.defineProperty(window, '__artReviewDrawCount', {value: canvas => counts.get(canvas) || 0});
})();
`
const inspect = `
  const canvas = [...document.querySelectorAll('canvas')].filter(c =>
    c.width > 0 && c.height > 0 && c.getBoundingClientRect().width > 200 &&
    getComputedStyle(c).visibility !== 'hidden' && getComputedStyle(c).display !== 'none'
  ).sort((a,b) => b.getBoundingClientRect().width*b.getBoundingClientRect().height - a.getBoundingClientRect().width*a.getBoundingClientRect().height)[0];
  const splash = document.querySelector('#game-loading');
  const draws = canvas ? window.__artReviewDrawCount?.(canvas) || 0 : 0;
  const gl = draws ? canvas.getContext('webgl2') : null;
  const ext = gl?.getExtension('WEBGL_debug_renderer_info');
  const info = document.querySelector('#info');
  return {
    url: location.href,
    ready: !!canvas && (!splash || splash.hidden) && !!gl && !gl.isContextLost() && draws > 0,
    loading: splash && !splash.hidden ? splash.innerText : null,
    status: document.querySelector('#status')?.innerText || document.querySelector('#banner')?.innerText || '',
    drawCount: draws, webgl: gl?.getParameter(gl.VERSION) || null,
    renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER) || null,
    width: innerWidth, height: innerHeight,
    canvas: canvas ? { width: canvas.width, height: canvas.height, quality: canvas.dataset.quality || null } : null,
    section: info?.innerText || null, loft: info?.dataset.artReview ? JSON.parse(info.dataset.artReview) : null,
    streaming: document.querySelector('#streamStats')?.innerText || null
  };
`
// A GL draw count alone can include warm-up / cleared buffers. Check the
// centre of the actual captured JPEG (away from HUD/controls) for scene detail.
// This is a blank-frame smoke check, not an automated aesthetic decision.
async function imageDetail(data) {
  return call('/execute/async', 'POST', { args: [data], script: `
    const [encoded, done] = arguments;
    const bytes = Uint8Array.from(atob(encoded), c => c.charCodeAt(0));
    createImageBitmap(new Blob([bytes], {type:'image/jpeg'})).then(bitmap => {
      const c = document.createElement('canvas'); c.width=96;c.height=54;
      const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0,96,54);bitmap.close();
      const px=ctx.getImageData(28,16,40,24).data;
      let sum=0,sq=0;const bins=new Set();
      for(let i=0;i<px.length;i+=4) {
        const l=px[i]*.2126+px[i+1]*.7152+px[i+2]*.0722;
        sum+=l;sq+=l*l;
        bins.add((px[i]>>4)*256+(px[i+1]>>4)*16+(px[i+2]>>4));
      }
      const n=px.length/4;
      done({deviation:Math.sqrt(Math.max(0,sq/n-(sum/n)**2)),colourBins:bins.size});
    }).catch(e=>done({error:String(e)}));
  ` })
}
async function screenshot(name, diagnostic=false) {
  let bytes, detail
  const file = name + '.jpg'
  for (let attempt=0;attempt<6;attempt++) {
    const image = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 88, fromSurface: true, captureBeyondViewport: false })
    bytes=Buffer.from(image.data,'base64')
    if (diagnostic) break
    detail=await imageDetail(image.data)
    if(detail.deviation>=5 && detail.colourBins>=8) break
    await delay(500)
  }
  if(!diagnostic && !(detail?.deviation>=5 && detail?.colourBins>=8)) {
    writeFileSync(join(out,file),bytes)
    throw Error('Blank or nearly uniform scene in '+file+': '+JSON.stringify(detail))
  }
  if (bytes.length < 1500 || bytes[0] !== 255 || bytes[1] !== 216) throw Error('Invalid JPEG: ' + file)
  writeFileSync(join(out, file), bytes)
  return file
}
function diagnosticErrors(logs) {
  return logs.filter(log => !/\/favicon\.ico(?:\b|$)/i.test(log.message) && (log.level === 'SEVERE' || /(?:Stored toys unavailable|Loft finishes unavailable|Loft hazard art unavailable|WebGL context lost|shader error|failed to load resource)/i.test(log.message)))
}
const reference = [
  { name: 'garage', path: '/?track=garage&quality=low', soundGate:true },
  { name: 'home-office', path: '/home-office.html?at=0.2&cat=1' },
  { name: 'nursery', path: '/?track=nursery', soundGate:true },
  { name: 'games-room', path: '/games-room.html?at=0.2' },
  { name: 'kitchen', path: '/kitchen.html?at=0.4&time=3&hold' },
]
const loft = [
  { name: 'loft-box-seed4', section: 'box', seed: 4, sign: -1 },
  { name: 'loft-box-seed5', section: 'box', seed: 5, sign: 1 },
  { name: 'loft-luggage-seed4', section: 'luggage', seed: 4, sign: 1 },
  { name: 'loft-luggage-seed1', section: 'luggage', seed: 1, sign: -1 },
].map(scene => ({ ...scene, path: '/loft.html?section=' + scene.section + '&seed=' + scene.seed + '&auto&stream=1&review=1' }))
async function scene(s) {
  const result = { ...s, status: 'failed', captures: [], logs: [], observations: [] }
  report.scenes.push(result)
  console.log('Opening', s.name, s.path)
  try {
    await call('/log', 'POST', { type: 'browser' })
    await call('/url', 'POST', { url: origin + s.path })
    const first = await waitFor(s.name + ' actual WebGL2 drawing', async () => {
      const state = await js(inspect)
      if (/browser with WebGL 2 enabled|Could not prepare the Loft|could not load/i.test(state.status)) throw Error(state.status)
      return state.ready && state.webgl.startsWith('WebGL 2') ? state : false
    })
    result.observations.push(first)
    if(s.soundGate) {
      // Real click, so the sound-gate backdrop does not darken the artwork.
      await waitFor('Garage start overlay',()=>js("return !!document.querySelector('#sound-gate[open] button')"),15_000)
      const button=await call('/element','POST',{using:'css selector',value:'#sound-gate[open] button'})
      await call('/element/'+button['element-6066-11e4-a52e-4f735466cecf']+'/click','POST',{})
      await waitFor('Garage start overlay cleared',()=>js("return !document.querySelector('#sound-gate[open]')"),15_000)
    }
    const next = await waitFor(s.name + ' continuing draw calls', async () => {
      const current = await js(inspect)
      return current.ready && current.drawCount > first.drawCount ? current : false
    }, 20_000, 100)
    report.backend ||= next.renderer
    if (next.width !== viewport.width || next.height !== viewport.height) throw Error('Unexpected viewport size')
    if (s.section && (next.canvas.width!==viewport.width || next.canvas.height!==viewport.height)) throw Error('Loft render canvas does not fill the negotiated viewport')
    if (!s.section) {
      result.captures.push(await screenshot(s.name))
      result.observations.push(next)
    } else if(s.static) {
      const state=await waitFor(s.name+' static art inspection',async()=>{
        const here=await js(inspect)
        return here.ready&&here.loft?.mode==='static'&&here.loft.id===s.section&&
          here.loft.seed===s.seed&&here.loft.sign===s.sign ? here : false
      },20_000,100)
      result.observations.push(state)
      result.captures.push(await screenshot(s.name))
    } else {
      // Capture an actual simulated mid-section view, not a forced camera pose.
      const middle = await waitFor(s.name + ' middle of section', async () => {
        const state = await js(inspect)
        return state.ready && state.loft?.id === s.section && state.loft.seed === s.seed &&
          state.loft.sign === s.sign && state.loft.localX >= 400 && state.loft.localX < 950 ? state : false
      }, 45_000, 100)
      result.observations.push(middle)
      result.captures.push(await screenshot(s.name + '-mid'))
      // At least one measured transition and continued draw calls. Not a phone FPS test.
      const crossed = await waitFor(s.name + ' streamed crossing', async () => {
        const state = await js(inspect)
        return state.ready && state.loft && state.loft.index > middle.loft.index &&
          state.drawCount > middle.drawCount ? state : false
      }, 50_000, 150)
      result.observations.push(crossed)
      result.captures.push(await screenshot(s.name + '-crossed'))
    }
    result.logs = await call('/log', 'POST', { type: 'browser' })
    if (diagnosticErrors(result.logs).length) throw Error('Rendering or resource errors in browser log')
    result.status = 'passed'
    console.log('PASS', s.name, result.captures.join(', '))
  } catch (error) {
    result.error = error.message
    try { result.observations.push(await js(inspect)); result.captures.push(await screenshot(s.name + '-failure',true)) } catch {}
    try { result.logs.push(...await call('/log', 'POST', { type: 'browser' })) } catch {}
    console.error('FAIL', s.name, result.error, JSON.stringify(result.observations.at(-1)??{}), diagnosticErrors(result.logs).slice(0,4))
  }
}

try {
  const hasLoft = existsSync('loft.html')
  if ((suite === 'loft' || suite.startsWith('scenes-')) && !hasLoft) throw Error('Loft not present on this ref')
  // Custom captures must be local paths, never remote URLs.
  const custom = process.env.ART_REVIEW_PATH || '/?track=garage&quality=low'
  const destination = new URL(custom, origin)
  if (suite === 'custom' && (!custom.startsWith('/') || destination.origin !== origin)) throw Error('Custom path must be local to the development server')
  let inspection=[]
  if(suite.startsWith('scenes-')) {
    const {section,firstSection}=await import('../src/loft/route.ts')
    const sign=suite==='scenes-up'?-1:1
    inspection=Array.from({length:20},(_,i)=>section(4,i).id).map(id=>{
      let seed=0
      while(section(seed,firstSection(seed,id)).sign!==sign && seed<500)seed++
      if(seed===500) throw Error('Could not find mirrored layout for '+id)
      return {name:'loft-'+id+'-'+suite.slice(7),section:id,seed,sign,static:true,
        path:'/loft.html?section='+id+'&seed='+seed+'&review=1&inspect=600'}
    })
  }
  const scenarios = inspection.length ? inspection : suite === 'custom' ? [{ name:'custom', path:destination.pathname + destination.search + destination.hash }] :
    [...(suite !== 'loft' ? reference : []), ...(suite !== 'reference' && hasLoft ? loft : [])]
  start(process.execPath, ['node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], 'Vite')
  const driver = process.env.CHROMEDRIVER || (process.env.CHROMEWEBDRIVER ? join(process.env.CHROMEWEBDRIVER, 'chromedriver') : 'chromedriver')
  start(driver, ['--port=9515'], 'ChromeDriver')
  await waitFor('Vite', async () => (await fetch(origin, { signal: AbortSignal.timeout(2000) })).ok, 30_000)
  await waitFor('ChromeDriver', async () => (await request('/status')).ready, 20_000)
  // SwANGLE uses a software GPU implementation. Only visit repository pages on localhost, never untrusted sites.
  const capabilities = {
    browserName: 'chrome', pageLoadStrategy: 'eager',
    'goog:chromeOptions': { args: ['--headless=new', '--use-gl=angle', '--use-angle=swiftshader', '--window-size=960,540', '--mute-audio'],
      ...(process.env.CHROME_BINARY ? { binary: process.env.CHROME_BINARY } : {}) },
    'goog:loggingPrefs': { browser: 'ALL' },
  }
  const opened = await request('/session', 'POST', { capabilities: { alwaysMatch: capabilities } })
  session = opened.sessionId
  report.browser = opened.capabilities.browserVersion
  await call('/timeouts', 'POST', { pageLoad: 60_000, script: 15_000, implicit: 0 })
  await cdp('Emulation.setDeviceMetricsOverride', viewport)
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: probe })
  // Gate the job on WebGL2 creation before loading large track assets.
  await call('/url', 'POST', { url: 'about:blank' })
  const gl = await js(`const c = document.createElement('canvas'); const g = c.getContext('webgl2');
    if (!g) return null; const ext = g.getExtension('WEBGL_debug_renderer_info');
    return { version: g.getParameter(g.VERSION), renderer: ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER) };`)
  if (!gl?.version.startsWith('WebGL 2')) throw Error('WebGL2 unavailable in runner; no visual result')
  report.backend = gl.renderer
  console.log('WEBGL2 VERIFIED', gl.version, gl.renderer, 'Chrome', report.browser)
  for (const s of scenarios) await scene(s)
  report.status = report.scenes.every(s => s.status === 'passed') ? 'passed' : 'failed'
} catch (error) {
  report.errors.push(error.message)
  console.error('BLOCKED', error.message)
} finally {
  if (session) try { await request('/session/' + session, 'DELETE') } catch {}
  for (const child of children.reverse()) child.kill()
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log('REPORT', JSON.stringify({status:report.status, backend:report.backend, browser:report.browser, scenes:report.scenes.map(({name,status,captures,error})=>({name,status,captures,error})), errors:report.errors}))
  process.exitCode = report.status === 'passed' ? 0 : report.status === 'blocked' ? 2 : 1
}
