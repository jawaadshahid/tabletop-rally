// Downloads the models and pictures a track needs. On a weak connection a file can stop part of the way and never fail, which used to
// leave the loading screen up for good. Here one that goes quiet is dropped and asked for again, and after a few tries it does fail.

/** Seconds without a byte before a file is asked for again, and how many times it is asked for. */
export const quietSeconds = 12, tries = 3

type File = { got: number; total: number }
const files = new Set<File>()
let listener: ((got: number, total: number) => void) | undefined

/** Hears how many bytes have arrived of all the files asked for so far. */
export function onDownload(heard: typeof listener) {
  listener = heard
}
function tell() {
  let got = 0, total = 0
  for (const file of files) {
    got += file.got
    total += Math.max(file.got, file.total)
  }
  listener?.(got, total)
}

async function attempt(url: string, file: File, cache?: RequestCache) {
  const stop = new AbortController()
  // Counted in ticks rather than by the clock: a phone busy building a room, or one put away, has not been waiting.
  let quiet = 0
  const watch = setInterval(() => { if (++quiet >= quietSeconds) stop.abort(new Error('Nothing arrived for ' + quietSeconds + ' seconds: ' + url)) }, 1000)
  try {
    const response = await fetch(url, { signal: stop.signal, cache })
    if (!response.ok) throw new Error(response.status + ' for ' + url)
    quiet = 0
    // A file sent zipped says how big it is zipped, but arrives here unzipped.
    file.total = response.headers.get('Content-Encoding') ? 0 : Number(response.headers.get('Content-Length')) || 0
    tell()
    if (!response.body) return await response.blob()
    const parts: Uint8Array<ArrayBuffer>[] = [], reader = response.body.getReader()
    for (let next = await reader.read(); !next.done; next = await reader.read()) {
      quiet = 0
      parts.push(next.value)
      file.got += next.value.length
      tell()
    }
    if (file.total && file.got < file.total) throw new Error('Only part arrived: ' + url)
    return new Blob(parts, { type: response.headers.get('Content-Type') ?? '' })
  } finally {
    clearInterval(watch)
  }
}

async function fetched(url: string, cache?: RequestCache) {
  const file = { got: 0, total: 0 }
  files.add(file)
  for (let left = tries - 1; ; left--) {
    try {
      return await attempt(url, file, cache)
    } catch (error) {
      file.got = 0
      if (!left) {
        files.delete(file)
        throw error
      }
      console.warn('Trying again', error)
      await new Promise(done => setTimeout(done, 500))
    }
  }
}

const ahead = new Map<string, Promise<Blob>>()
/** Starts on a file before whatever needs it is ready to ask. The first to ask for it gets this one. */
export function downloadAhead(url: string) {
  if (ahead.has(url)) return
  const file = fetched(url)
  file.catch(() => {})      // whoever asks for it hears of the failure
  ahead.set(url, file)
}

/** `cache` is fetch's own. A file that the page also shows as a plain picture needs 'reload': the copy kept from that came without leave
 *  to be read by a script, when it came from the host that our files are sent from, and the browser refuses it here. */
export function download(url: string, cache?: RequestCache) {
  const early = ahead.get(url)
  ahead.delete(url)
  return early ?? fetched(url, cache)
}
