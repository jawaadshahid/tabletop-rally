import test from 'node:test'
import assert from 'node:assert/strict'
import { loftDiagnostics } from '../src/loft/diagnostics.ts'

function page({stream=true,metrics=true}={}) {
  const listeners={},attrs={},classes=new Set()
  const button={hidden:true,textContent:'',setAttribute(k,v){attrs[k]=v},addEventListener(k,f){listeners[k]=f}}
  const streamPanel=stream?{id:'streamStats',textContent:'stream values'}:null
  const metricsPanel=metrics?{id:'',textContent:'network values'}:null
  const elements={'#diagnosticsToggle':button,'#streamStats':streamPanel,'.metrics-dock':metricsPanel}
  const doc={querySelector:k=>elements[k],body:{classList:{toggle(k,value){if(value)classes.add(k);else classes.delete(k)}}}}
  const control=loftDiagnostics(doc)
  return {control,button,attrs,classes,streamPanel,metricsPanel,click:()=>listeners.click()}
}

test('Loft stats collapse without removing either metrics panel, and reopen once at the finish',()=>{
  const p=page()
  assert.equal(p.button.hidden,false)
  assert.equal(p.attrs['aria-controls'],'streamStats loftMetrics')
  assert.equal(p.button.textContent,'Hide stats')
  p.click()
  assert.equal(p.button.textContent,'Show stats')
  assert.equal(p.attrs['aria-expanded'],'false')
  assert.ok(p.classes.has('loft-diagnostics-collapsed'))
  assert.equal(p.streamPanel.textContent,'stream values')
  assert.equal(p.metricsPanel.textContent,'network values')
  p.control.matchFinished(false)
  assert.ok(p.classes.has('loft-diagnostics-collapsed'))
  p.control.matchFinished(true)
  assert.equal(p.attrs['aria-expanded'],'true')
  assert.ok(!p.classes.has('loft-diagnostics-collapsed'))
  p.click();p.control.matchFinished(true)
  assert.ok(p.classes.has('loft-diagnostics-collapsed'),'can collapse again on results')
  p.control.matchFinished(false);p.control.matchFinished(true)
  assert.ok(!p.classes.has('loft-diagnostics-collapsed'),'next match also reopens')
})

test('toggle is available with either panel and hidden when diagnostics are absent',()=>{
  for(const flags of [{stream:true,metrics:false},{stream:false,metrics:true}]) {
    const p=page(flags);assert.equal(p.button.hidden,false);p.click();assert.ok(p.classes.has('loft-diagnostics-collapsed'))
    assert.equal(p.attrs['aria-controls'],flags.stream?'streamStats':'loftMetrics')
  }
  assert.equal(page({stream:false,metrics:false}).button.hidden,true)
})
