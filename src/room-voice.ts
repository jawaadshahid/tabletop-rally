import type { VoiceMessage, VoiceRequest, VoiceSignal } from './voice-protocol.ts'

type VoicePeer = {
  connection: RTCPeerConnection
  audio: HTMLAudioElement
  slot: number
  initiator: boolean
  relay: boolean
  retries: number
  timer?: number
  exhausted?: boolean
  pending: RTCIceCandidateInit[]
  tasks: Promise<void>
}

function hasRelay(servers: RTCIceServer[]) {
  return servers.some(server => [server.urls].flat().some(url => /^turns?:/.test(url)))
}

export class RoomVoice {
  private readonly onVoice: (joined: boolean) => void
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

  private readonly opener: HTMLButtonElement
  private readonly send: (request: VoiceRequest) => boolean
  private readonly name: (slot: number) => string

  constructor(dialog: HTMLDialogElement, opener: HTMLButtonElement,
    send: (request: VoiceRequest) => boolean, name: (slot: number) => string, onVoice = (_joined: boolean) => {}) {
    this.onVoice = onVoice
    this.opener = opener
    this.send = send
    this.name = name
    this.start = dialog.querySelector('#voice-join')!
    this.mic = dialog.querySelector('#voice-mic')!
    this.leave = dialog.querySelector('#voice-leave')!
    this.status = dialog.querySelector('#voice-status')!
    this.listeners = dialog.querySelector('#voice-listeners')!
    this.opener.addEventListener('click', () => {
      this.render()
      dialog.showModal()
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
      this.onVoice(true)
      this.message = 'Joined voice.'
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
          window.clearTimeout(peer.timer)
          peer.connection.close()
          peer.audio.remove()
          this.peers.delete(slot)
          this.muted.delete(slot)
        }
      }
      for (const slot of others) {
        const existing = this.peers.get(slot)
        if (existing) {
          // Refresh credentials for future ICE restarts without interrupting live audio.
          try {
            existing.connection.setConfiguration({ iceServers: message.iceServers })
            const relay = hasRelay(message.iceServers)
            if (relay && !existing.relay && existing.exhausted) {
              existing.exhausted = false
              existing.retries = 0
              this.watch(existing, 1000)
            }
            existing.relay = relay
          } catch { /* Keep the current working configuration. */ }
          continue
        }
        try {
          const peer = this.createPeer(slot, message.iceServers, local < slot)
          if (peer.initiator) this.offer(peer)
          this.watch(peer)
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

  private createPeer(slot: number, iceServers: RTCIceServer[], initiator: boolean) {
    const connection = new RTCPeerConnection({ iceServers })
    const audio = document.createElement('audio')
    audio.autoplay = true
    audio.setAttribute('playsinline', '')
    audio.hidden = true
    const relay = hasRelay(iceServers)
    const peer: VoicePeer = { connection, audio, slot, initiator, relay, retries: 0, pending: [], tasks: Promise.resolve() }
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
      if (connection.connectionState === 'connected') {
        window.clearTimeout(peer.timer)
        peer.timer = undefined
        peer.retries = 0
        peer.exhausted = false
      } else if (connection.connectionState === 'failed' || connection.connectionState === 'disconnected') {
        if (peer.timer === undefined || peer.retries === 0) this.watch(peer, 3000)
      }
      this.render()
    })
    for (const track of this.stream!.getAudioTracks()) connection.addTrack(track, this.stream!)
    return peer
  }

  private offer(peer: VoicePeer) {
    this.queue(peer, async () => {
      const offer = await peer.connection.createOffer({ iceRestart: peer.retries > 0 })
      await peer.connection.setLocalDescription(offer)
      this.sendDescription(peer.slot, peer)
    })
  }

  // Only the original offerer restarts ICE. Both drivers keep their microphone,
  // local mute choices and connections to everyone else in the room.
  private watch(peer: VoicePeer, delay = 12000) {
    if (peer.exhausted) return
    window.clearTimeout(peer.timer)
    peer.timer = window.setTimeout(() => {
      if (this.peers.get(peer.slot) !== peer || peer.connection.connectionState === 'connected') return
      if (peer.retries < 2) {
        peer.retries++
        if (peer.initiator) this.offer(peer)
        this.watch(peer)
      } else {
        peer.exhausted = true
      }
      this.render()
    }, delay)
  }

  private queue(peer: VoicePeer, task: () => Promise<void>) {
    peer.tasks = peer.tasks.then(async () => {
      if (peer.connection.signalingState !== 'closed') await task()
    }).catch(() => {
      if (peer.connection.signalingState === 'closed') return
      if (peer.retries === 0 && peer.connection.connectionState !== 'connected') this.watch(peer, 3000)
    })
  }

  private sendDescription(slot: number, peer: VoicePeer) {
    if (this.peers.get(slot) !== peer) return
    const description = peer.connection.localDescription
    if (description?.type === 'offer' || description?.type === 'answer') {
      this.send({ voice: 'signal', to: slot, signal: { type: description.type, sdp: description.sdp } })
    }
  }

  private async addCandidate(peer: VoicePeer, candidate: RTCIceCandidateInit) {
    try {
      await peer.connection.addIceCandidate(candidate)
    } catch {
      // A stale or unusable route must not prevent sending the answer.
      // The connection state and timeout cover failure of all routes.
    }
  }

  private async receiveSignal(slot: number, peer: VoicePeer, signal: VoiceSignal) {
    const connection = peer.connection
    if (signal.type === 'ice') {
      if (connection.remoteDescription) await this.addCandidate(peer, signal.candidate)
      else if (peer.pending.length < 64) peer.pending.push(signal.candidate)
      return
    }
    await connection.setRemoteDescription(signal)
    for (const candidate of peer.pending.splice(0)) await this.addCandidate(peer, candidate)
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
    this.onVoice(false)
    for (const { connection, audio, timer } of this.peers.values()) {
      window.clearTimeout(timer)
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
    const peers = [...this.peers.values()]
    const failed = peers.find(peer => peer.exhausted)
    const retrying = peers.find(peer => peer.retries > 0)
    const status = failed ? 'Could not connect to ' + this.name(failed.slot) +
      (failed.relay ? '. Try leaving and rejoining voice.' : '. No voice relay is configured. Try the same Wi-Fi network.')
      : retrying ? 'Reconnecting to ' + this.name(retrying.slot) + '…'
      : this.message
    if (this.status.textContent !== status) this.status.textContent = status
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
