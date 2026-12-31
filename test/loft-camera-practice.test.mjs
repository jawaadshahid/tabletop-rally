import test from 'node:test'
import assert from 'node:assert/strict'
import { loftCamera, loftPitch } from '../src/loft/camera.ts'
import { loftPractice, loftPracticeSettings } from '../src/loft/practice.ts'
import { negotiateSharedView } from '../src/track-camera.ts'

const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,`${a} != ${b}`)
test('Loft orthographic camera fits the exact shared ground rectangle on every orientation',()=>{
  const devices=[{width:390,height:844},{width:844,height:390},{width:1920,height:1080}]
  const view=negotiateSharedView(devices)
  for(const {width,height} of devices) {
    const fit=loftCamera(view,width,height)
    assert.ok(fit.widthFraction<=1+1e-9 && fit.heightFraction<=1+1e-9)
    close(Math.max(fit.widthFraction,fit.heightFraction),1)
    close(fit.widthFraction*2*fit.halfWidth,view.width)
    close(fit.heightFraction*2*fit.orthoHeight,view.height*Math.sin(loftPitch))
    assert.deepEqual(fit,loftCamera(view,width*2,height*2),'pixel density must not affect world zoom')
  }
})
test('only local development practice accepts fixed layout and bounded delay controls',()=>{
  const url=q=>new URL('http://localhost/loft.html?'+q)
  assert.deepEqual(loftPracticeSettings(url('rtt=80&jitter=30&seed=4&section=rafters'),true),{rtt:80,jitter:30,course:{seed:4,section:'rafters'},auto:false})
  assert.equal(loftPracticeSettings(url('rtt=80&seed=4&auto'),true).auto,true)
  assert.equal(loftPracticeSettings(url('rtt=80&seed=4&auto&network=1'),true),undefined)
  assert.equal(loftPracticeSettings(url('rtt=80&seed=4&auto&room=0123456789abcdef'),true),undefined)
  assert.equal(loftPracticeSettings(url('rtt=80&seed=4&auto'),false),undefined)
  assert.equal(loftPracticeSettings(url('rtt=80&seed=4'),false),undefined)
  assert.equal(loftPracticeSettings(url('rtt=80&room=0123456789abcdef&seed=4'),true),undefined)
  assert.equal(loftPracticeSettings(url('rtt=80&network=1&seed=4'),true),undefined)
  assert.equal(loftPracticeSettings(url('rtt=501&seed=4'),true),undefined)
  assert.equal(loftPracticeSettings(url('rtt=0&jitter=251'),true).jitter,0)
  assert.deepEqual(loftPractice(url('seed=-2147483648&section=nope').searchParams),{seed:-2147483648})
  for(const seed of ['2147483648','-2147483649','4.5','bad','']) assert.equal(loftPractice(url('seed='+seed).searchParams),undefined)
})
