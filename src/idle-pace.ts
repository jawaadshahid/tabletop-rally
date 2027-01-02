// Is the phone saving its battery? An iPhone's Low Power Mode shows a page 30 pictures a second however little is drawn, which looks
// just like a phone that cannot keep up. The difference shows before there is anything to draw: a phone that is only slow is quick then.
const gaps: number[] = []
/** `gaps`: the ms between pictures while little was being drawn. Hardly any shorter than 30 a second, and the phone is holding the page to that. */
export const held = (gaps: number[]) => gaps.length >= 20 && [...gaps].sort((a, b) => a - b)[gaps.length >> 2] > 28
/** Whether the page was being held to 30 pictures a second when it opened. */
export const saving = () => held(gaps)
if (typeof requestAnimationFrame !== 'undefined') {
  let before = 0
  requestAnimationFrame(function next(now) {
    // A long gap is the page being made, or hidden, and says nothing.
    if (before && now - before < 100) gaps.push(now - before)
    before = now
    if (gaps.length < 60) requestAnimationFrame(next)
  })
}
