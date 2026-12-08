export const assets: ReadonlyMap<string, {
  faces: readonly { p: readonly number[][]; color: readonly number[] }[]
}>
export type DeskProp = { asset: string; x: number; y: number; z: number; yaw: number; pitch: number; extras: { role?: string } }
export const scene: readonly DeskProp[]
export const lampShadowComponents: readonly (readonly { p: readonly number[][] }[])[]
export function transform(point: number[], pose: DeskProp): [number, number, number]
