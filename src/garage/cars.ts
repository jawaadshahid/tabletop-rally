// The cars a driver can pick in the Garage Shed. They look different and drive the same: all share one footprint
// (src/car-bounds.ts), wheelbase and handling. Each is built by a script in art/garage/car/ (see sculpt.py there).
import coupeModel from '../assets/garage/garage-car.glb?url&no-inline'
import coupePicture from '../assets/garage/garage-car-picture.webp?url&no-inline'
import coupeShadow from '../assets/garage/garage-car-shadow.png?url&no-inline'
import hyperModel from '../assets/garage/garage-car-hyper.glb?url&no-inline'
import hyperPicture from '../assets/garage/garage-car-hyper-picture.webp?url&no-inline'
import hyperShadow from '../assets/garage/garage-car-hyper-shadow.png?url&no-inline'
import enduranceModel from '../assets/garage/garage-car-endurance.glb?url&no-inline'
import endurancePicture from '../assets/garage/garage-car-endurance-picture.webp?url&no-inline'
import enduranceShadow from '../assets/garage/garage-car-endurance-shadow.png?url&no-inline'
import wedgeModel from '../assets/garage/garage-car-wedge.glb?url&no-inline'
import wedgePicture from '../assets/garage/garage-car-wedge-picture.webp?url&no-inline'
import wedgeShadow from '../assets/garage/garage-car-wedge-shadow.png?url&no-inline'
import stealthModel from '../assets/garage/garage-car-stealth.glb?url&no-inline'
import stealthPicture from '../assets/garage/garage-car-stealth-picture.webp?url&no-inline'
import stealthShadow from '../assets/garage/garage-car-stealth-shadow.png?url&no-inline'
import classicModel from '../assets/garage/garage-car-classic.glb?url&no-inline'
import classicPicture from '../assets/garage/garage-car-classic-picture.webp?url&no-inline'
import classicShadow from '../assets/garage/garage-car-classic-shadow.png?url&no-inline'
import finModel from '../assets/garage/garage-car-fin.glb?url&no-inline'
import finPicture from '../assets/garage/garage-car-fin-picture.webp?url&no-inline'
import finShadow from '../assets/garage/garage-car-fin-shadow.png?url&no-inline'
import speedsterModel from '../assets/garage/garage-car-speedster.glb?url&no-inline'
import speedsterPicture from '../assets/garage/garage-car-speedster-picture.webp?url&no-inline'
import speedsterShadow from '../assets/garage/garage-car-speedster-shadow.png?url&no-inline'

/** `satin` paint has a thin, dull lacquer: light spreads over it instead of drawing sharp lines. */
export type GarageCarModel = { id: string; name: string; tint: number; satin?: boolean; model: string; shadow: string; picture: string }

/** The first is what a new driver gets. */
export const garageCars: readonly GarageCarModel[] = [
  { id: 'coupe', name: 'Whiteout', tint: 0xced2d8,
    model: coupeModel, shadow: coupeShadow, picture: coupePicture },
  { id: 'hyper', name: 'Voltage', tint: 0x074db5,
    model: hyperModel, shadow: hyperShadow, picture: hyperPicture },
  { id: 'endurance', name: 'Thunder Seven', tint: 0x7fb4dc,
    model: enduranceModel, shadow: enduranceShadow, picture: endurancePicture },
  { id: 'wedge', name: 'Razorback', tint: 0xe9eaec,
    model: wedgeModel, shadow: wedgeShadow, picture: wedgePicture },
  { id: 'stealth', name: 'Shadowstrike', tint: 0x7d8798, satin: true,
    model: stealthModel, shadow: stealthShadow, picture: stealthPicture },
  { id: 'classic', name: 'Redline', tint: 0xbe0208,
    model: classicModel, shadow: classicShadow, picture: classicPicture },
  { id: 'speedster', name: 'Riptide', tint: 0x1fb2c0,
    model: speedsterModel, shadow: speedsterShadow, picture: speedsterPicture },
  { id: 'fin', name: 'Quicksilver', tint: 0xb2b8c0,
    model: finModel, shadow: finShadow, picture: finPicture },
]
