import type { VoiceMessage, VoiceRequest, VoiceSignal } from './voice-protocol.ts'

type VoicePeer = {
  connection: RTCPeerConnection
  audio: HTMLAudioElement
  pending: RTCIceCandidateInit[]
  tasks: Promise<void>
}

export class RoomVoice {
  private stream?: MediaStream
  private joining = false
  private generation = 0
  private readonly peers = new Map<number, VoicePeer>()
  private readonly muted = new Set<number>()
  private message = ''
  private readonly start: HTMLButtonElement
  private readonly mic: HTMLButtonElement
  private readonly leave: HTMLButtonElement
  private readonly status: HTMLParagraphElement
  private readonly listeners: HTMLUListElement

  constructor(private readonly dialog: HTMLDialogElement, private readonly opener: HTMLButtonElement,
    private readonly send: (request: VoiceRequest) => boolean,
    private readonly name: (slot: number) => string) {
    this.start = dialog.querySelector('#voice-join')!
    this.mic = dialog.querySelector('#voice-mic')!
    this.leave = dialog.querySelector('#voice-leave')!
    this.status = dialog.querySelector('#voice-status')!
    this.listeners = dialog.querySelector('#voice-listeners')!
    this.opener.addEventListener('click', () => {
      this.render()
      this.dialog.showModal()
      for (const { audio } of this.peers.values()) this.play(audio)
    })
    this.start.addEventListener('click', () => void this.join())
    this.mic.addEventListener('click', () => {
      const track = this.stream?.getAudioTracks()[0]
      if (track) track.enabled = !track.enabled
      for (const { audio } of this.peers.values()) this.play(audio)
      this.render()
    })
    this.leave.addEventListener('click', () => this.disconnect(true))
    window.addEventListener('pagehide', () => this.disconnect(true))
  }

  private async join() {
    if (this.joining || this.stream) return
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      this.message = 'Voice needs a supported browser and HTTPS.'
      this.render()
      return
    }
    const generation = ++this.generation
    this.joining = true
    this.message = 'Waiting for microphone permission…'
    this.render()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true }, video: false,
      })
      if (generation !== this.generation) {
        for (const track of stream.getTracks()) track.stop()
        return
      }
      for (const track of stream.getAudioTracks()) {
        track.enabled = false
        track.addEventListener('ended', () => {
          if (this.stream === stream) this.disconnect(true, 'Microphone disconnected. Join voice to try again.')
        })
      }
      this.stream = stream
      if (!this.send({ voice: 'join' })) {
        this.disconnect(false, 'Connect to the race room before joining voice.')
        return
      }
      this.message = 'You joined with your microphone muted.'
    } catch {
      if (generation === this.generation) this.message = 'Microphone unavailable. Check browser permissions and try again.'
    } finally {
      if (generation === this.generation) {
        this.joining = false
        this.render()
      }
    }
  }

  receive(message: VoiceMessage, local: number) {
    if (!this.stream) return
    if (message.voice === 'roster') {
      const others = new Set(message.slots.filter(slot => slot !== local))
      for (const [slot, peer] of this.peers) {
        if (!others.has(slot)) {
          peer.connection.close()
          peer.audio.remove()
          this.peers.delete(slot)
          this.muted.delete(slot)
        }
      }
      for (const slot of others) {
        if (this.peers.has(slot)) continue
        try {
          const peer = this.createPeer(slot, message.iceServers)
          if (local < slot) this.queue(peer, async () => {
            await peer.connection.setLocalDescription(await peer.connection.createOffer())
            this.sendDescription(slot, peer)
          })
        } catch {
          this.message = 'Voice connection unavailable. Leave and rejoin voice to retry.'
        }
      }
      this.render()
    } else {
      const peer = this.peers.get(message.from)
      if (peer) this.queue(peer, () => this.receiveSignal(message.from, peer, message.signal))
    }
  }

  private createPeer(slot: number, iceServers: RTCIceServer[]) {
    const connection = new RTCPeerConnection({ iceServers })
    const audio = document.createElement('audio')
    audio.autoplay = true
    audio.setAttribute('playsinline', '')
    audio.hidden = true
    const peer = { connection, audio, pending: [], tasks: Promise.resolve() } satisfies VoicePeer
    this.peers.set(slot, peer)
    document.body.append(audio)
    connection.addEventListener('icecandidate', ({ candidate }) => {
      if (candidate && this.peers.get(slot) === peer) {
        this.send({ voice: 'signal', to: slot, signal: { type: 'ice', candidate: candidate.toJSON() } })
      }
    })
    connection.addEventListener('track', ({ streams, track }) => {
      if (this.peers.get(slot) !== peer) return
      audio.srcObject = streams[0] ?? new MediaStream([track])
      this.play(audio)
    })
    connection.addEventListener('connectionstatechange', () => {
      if (this.peers.get(slot) !== peer) return
      if (connection.connectionState === 'failed') this.message = 'A voice connection failed. Leave and rejoin voice to retry.'
      this.render()
    })
    for (const track of this.stream!.getAudioTracks()) connection.addTrack(track, this.stream!)
    return peer
  }

  private queue(peer: VoicePeer, task: () => Promise<void>) {
    peer.tasks = peer.tasks.then(async () => {
      if (peer.connection.signalingState !== 'closed') await task()
    }).catch(() => {
      if (peer.connection.signalingState === 'closed') return
      this.message = 'A voice connection failed. Leave and rejoin voice to retry.'
      this.render()
    })
  }

  private sendDescription(slot: number, peer: VoicePeer) {
    if (this.peers.get(slot) !== peer) return
    const description = peer.connection.localDescription
    if (description?.type === 'offer' || description?.type === 'answer') {
      this.send({ voice: 'signal', to: slot, signal: { type: description.type, sdp: description.sdp } })
    }
  }

  private async receiveSignal(slot: number, peer: VoicePeer, signal: VoiceSignal) {
    const connection = peer.connection
    if (signal.type === 'ice') {
      if (connection.remoteDescription) await connection.addIceCandidate(signal.candidate)
      else if (peer.pending.length < 64) peer.pending.push(signal.candidate)
      return
    }
    await connection.setRemoteDescription(signal)
    for (const candidate of peer.pending.splice(0)) await connection.addIceCandidate(candidate)
    if (signal.type === 'offer') {
      await connection.setLocalDescription(await connection.createAnswer())
      this.sendDescription(slot, peer)
    }
  }

  private play(audio: HTMLAudioElement) {
    if (audio.srcObject && !audio.muted) void audio.play().catch(() => {
      if (!audio.isConnected) return
      this.message = 'Tap Voice chat in the race to enable audio.'
      this.render()
    })
  }

  disconnect(notify = false, message = '') {
    ++this.generation
    this.joining = false
    if (notify && this.stream) this.send({ voice: 'leave' })
    for (const track of this.stream?.getTracks() ?? []) track.stop()
    this.stream = undefined
    for (const { connection, audio } of this.peers.values()) {
      connection.close()
      audio.remove()
    }
    this.peers.clear()
    this.muted.clear()
    this.message = message
    this.render()
  }

  private render() {
    const track = this.stream?.getAudioTracks()[0]
    this.opener.textContent = track ? (track.enabled ? 'Voice · Mic on' : 'Voice · Mic off') : 'Voice chat'
    this.start.hidden = !!track
    this.start.disabled = this.joining
    this.mic.hidden = this.leave.hidden = !track
    this.mic.textContent = track?.enabled ? 'Mute my mic' : 'Unmute my mic'
    if (this.status.textContent !== this.message) this.status.textContent = this.message
    const focusedSlot = this.listeners.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).dataset.voiceSlot : undefined
    this.listeners.replaceChildren(...[...this.peers].map(([slot, peer]) => {
      const row = document.createElement('li')
      const button = document.createElement('button')
      const label = document.createElement('span')
      label.textContent = this.name(slot)
      button.type = 'button'
      button.dataset.voiceSlot = String(slot)
      button.textContent = this.muted.has(slot) ? 'Unmute' : 'Mute'
      button.setAttribute('aria-label', button.textContent + ' ' + label.textContent)
      button.addEventListener('click', () => {
        if (this.muted.has(slot)) this.muted.delete(slot)
        else this.muted.add(slot)
        peer.audio.muted = this.muted.has(slot)
        this.play(peer.audio)
        this.render()
      })
      row.append(label, button)
      return row
    }))
    if (focusedSlot !== undefined) this.listeners.querySelector<HTMLButtonElement>(`[data-voice-slot="${focusedSlot}"]`)?.focus()
  }
}
