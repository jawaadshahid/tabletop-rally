// Plays the recorded music, one song at a time, each repeating for ever.
import { allSongs, type Song } from './songs.ts'

const urls = import.meta.glob<string>('./assets/music/*.m4a', { query: '?url&no-inline', import: 'default', eager: true })
const urlOf = (song: Song) => urls['./assets/music/' + song.file + '.m4a']

/** Browsers may leave a little silence before a compressed recording. Repeating slightly late keeps the join clean whatever they do. */
const late = .2
/** Unpacked at this rate, a song takes two thirds of the memory it would at 48 kHz. The files hold nothing higher than it can carry. */
const rate = 32000

async function unpack(ctx: BaseAudioContext, packed: ArrayBuffer) {
  // Unpacking empties the buffer it is given, so the second try needs a copy.
  try { return await new OfflineAudioContext(2, 1, rate).decodeAudioData(packed.slice(0)) }
  catch { return ctx.decodeAudioData(packed) }
}

async function download(song: Song) {
  const response = await fetch(urlOf(song))
  if (!response.ok) throw Error(song.name + ' did not load: ' + response.status)
  return response.arrayBuffer()
}

/** Downloads a song ahead of the race it is for. The browser keeps it, so playing it later does not download it again. */
export function fetchAhead(name: string) {
  const song = allSongs.find(each => each.name === name)
  if (song) void download(song).catch(() => { /* It is asked for again when it plays. */ })
}

export function musicPlayer(ctx: BaseAudioContext, out: AudioNode) {
  let wanted: string | undefined
  let playing: { source: AudioBufferSourceNode; level: GainNode } | undefined

  function hush() {
    if (!playing) return
    const { source, level } = playing
    playing = undefined
    level.gain.setTargetAtTime(0, ctx.currentTime, .12)
    source.stop(ctx.currentTime + .8)
    source.onended = () => level.disconnect()
  }

  return {
    /** Changes to this song, from its start, or to silence. Asking again for the one that is playing leaves it alone. */
    play(name: string | undefined) {
      if (name === wanted) return
      wanted = name
      hush()
      const song = allSongs.find(each => each.name === name)
      if (!song) return
      download(song).then(packed => wanted === name ? unpack(ctx, packed) : undefined).then(buffer => {
        // Something else may have been asked for while this was on its way.
        if (!buffer || wanted !== name || playing) return
        const source = ctx.createBufferSource(), level = ctx.createGain()
        source.buffer = buffer
        source.loop = true
        source.loopStart = song.from + late
        source.loopEnd = song.to + late
        source.connect(level).connect(out)
        source.start()
        playing = { source, level }
      }).catch(error => {
        console.warn(error)
        // So that the next change of screen or setting tries again.
        if (wanted === name) wanted = undefined
      })
    },
  }
}
