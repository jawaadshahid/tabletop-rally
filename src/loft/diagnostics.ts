// Visibility only: the stream monitor and OnlineRoom metrics keep recording
// and updating their original panels even when they are not displayed.
export function loftDiagnostics(doc:Document) {
  const button=doc.querySelector<HTMLButtonElement>('#diagnosticsToggle')!
  const stream=doc.querySelector<HTMLElement>('#streamStats')
  const metrics=doc.querySelector<HTMLElement>('.metrics-dock')
  if(metrics) metrics.id='loftMetrics'
  const panels=[stream,metrics].filter((panel):panel is HTMLElement=>!!panel)
  button.hidden=!panels.length
  button.setAttribute('aria-controls',panels.map(p=>p.id).join(' '))
  let collapsed=false, finished=false
  function show(hide:boolean) {
    collapsed=hide
    doc.body.classList.toggle('loft-diagnostics-collapsed',collapsed)
    button.textContent=collapsed?'Show stats':'Hide stats'
    button.setAttribute('aria-expanded',String(!collapsed))
  }
  show(false)
  button.addEventListener('click',()=>show(!collapsed))
  return { matchFinished(value:boolean) {
    // Expand once at the end, rather than on every finished frame, so players
    // can still collapse the results again if they want to inspect the view.
    if(value && !finished) show(false)
    finished=value
  } }
}
