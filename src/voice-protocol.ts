export type VoiceOffer = { type: 'offer' | 'answer'; sdp: string }
export type VoiceCandidate = { type: 'ice'; candidate: RTCIceCandidateInit }
export type VoiceSignal = VoiceOffer | VoiceCandidate
export type VoiceRequest = { voice: 'join' | 'leave' } |
  { voice: 'signal'; to: number; signal: VoiceSignal }
export type VoiceMessage = { voice: 'roster'; slots: number[]; iceServers: RTCIceServer[] } |
  { voice: 'signal'; from: number; signal: VoiceSignal }

export function parseVoiceSignal(value: unknown): VoiceSignal | undefined {
  if (!value || typeof value !== 'object' || !('type' in value)) return
  if ((value.type === 'offer' || value.type === 'answer') && 'sdp' in value &&
      typeof value.sdp === 'string' && value.sdp.length <= 3500) {
    return { type: value.type, sdp: value.sdp }
  }
  if (value.type !== 'ice' || !('candidate' in value) || !value.candidate ||
      typeof value.candidate !== 'object') return
  const ice = value.candidate as Record<string, unknown>
  if (typeof ice.candidate !== 'string' || ice.candidate.length > 1024 ||
      !(ice.sdpMid === null || (typeof ice.sdpMid === 'string' && ice.sdpMid.length <= 32)) ||
      !(ice.sdpMLineIndex === null || ice.sdpMLineIndex === 0)) return
  return { type: 'ice', candidate: { candidate: ice.candidate, sdpMid: ice.sdpMid, sdpMLineIndex: ice.sdpMLineIndex } }
}
