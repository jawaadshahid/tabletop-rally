// The cars a driver can pick in the Garage Shed. They look and sound different and drive the same: all share one footprint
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
import type { Engine } from './engine-sound.ts'

/** `satin` paint has a thin, dull lacquer: light spreads over it instead of drawing sharp lines. */
export type GarageCarModel = { id: string; name: string; tint: number; satin?: boolean; engine: Engine; model: string; shadow: string; picture: string }

/** The first is what a new driver gets. */
export const garageCars: readonly GarageCarModel[] = [
  { id: 'coupe', name: 'Whiteout', tint: 0xced2d8,
    engine: { cylinders: 6, idle: 950, top: 7600, lope: .12, pipes: [150, 330, 720], rasp: .34, bright: 2600 }, model: coupeModel, shadow: coupeShadow, picture: coupePicture },
  { id: 'hyper', name: 'Voltage', tint: 0x074db5,
    engine: { cylinders: 16, idle: 800, top: 6400, lope: .05, pipes: [95, 210, 480], rasp: .22, bright: 1700, whistle: 1 }, model: hyperModel, shadow: hyperShadow, picture: hyperPicture },
  { id: 'endurance', name: 'Thunder Seven', tint: 0x7fb4dc,
    engine: { cylinders: 8, idle: 850, top: 6200, lope: .62, pipes: [92, 185, 420], rasp: .36, bright: 2000 }, model: enduranceModel, shadow: enduranceShadow, picture: endurancePicture },
  { id: 'wedge', name: 'Razorback', tint: 0xe9eaec,
    engine: { cylinders: 10, idle: 1000, top: 7800, lope: .16, pipes: [170, 410, 900], rasp: .26, bright: 3000 }, model: wedgeModel, shadow: wedgeShadow, picture: wedgePicture },
  { id: 'stealth', name: 'Shadowstrike', tint: 0x7d8798, satin: true,
    engine: { cylinders: 12, idle: 850, top: 6800, lope: .04, pipes: [120, 250, 560], rasp: .14, bright: 1500, whistle: .4 }, model: stealthModel, shadow: stealthShadow, picture: stealthPicture },
  { id: 'classic', name: 'Redline', tint: 0xbe0208,
    engine: { cylinders: 12, idle: 900, top: 7200, lope: .1, pipes: [140, 300, 640], rasp: .4, bright: 2400 }, model: classicModel, shadow: classicShadow, picture: classicPicture },
  { id: 'speedster', name: 'Riptide', tint: 0x1fb2c0,
    engine: { cylinders: 4, idle: 1000, top: 7400, lope: .2, pipes: [180, 390, 820], rasp: .3, bright: 2300 }, model: speedsterModel, shadow: speedsterShadow, picture: speedsterPicture },
  { id: 'fin', name: 'Quicksilver', tint: 0xb2b8c0,
    engine: { cylinders: 8, idle: 1000, top: 8000, lope: .06, pipes: [160, 360, 800], rasp: .24, bright: 2800, whistle: .5 }, model: finModel, shadow: finShadow, picture: finPicture },
]
