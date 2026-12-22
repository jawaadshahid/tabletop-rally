// The cars a driver can pick in the Garage Shed. They look different and drive the same: all share one footprint
// (src/car-bounds.ts), wheelbase and handling. Each is built by a script in art/garage/car/ (see sculpt.py there).
import coupeModel from '../assets/garage/garage-car.glb?url&no-inline'
import coupePicture from '../assets/garage/garage-car-picture.webp?url&no-inline'
import coupeShadow from '../assets/garage/garage-car-shadow.png?url&no-inline'
import hyperModel from '../assets/garage/garage-car-hyper.glb?url&no-inline'
import hyperPicture from '../assets/garage/garage-car-hyper-picture.webp?url&no-inline'
import hyperShadow from '../assets/garage/garage-car-hyper-shadow.png?url&no-inline'

export type GarageCarModel = { id: string; name: string; tint: number; model: string; shadow: string; picture: string }

/** The first is what a new driver gets. */
export const garageCars: readonly GarageCarModel[] = [
  { id: 'coupe', name: 'White coupe', tint: 0xced2d8, model: coupeModel, shadow: coupeShadow, picture: coupePicture },
  { id: 'hyper', name: 'Blue hypercar', tint: 0x074db5, model: hyperModel, shadow: hyperShadow, picture: hyperPicture },
]
