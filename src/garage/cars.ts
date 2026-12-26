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
import rallyModel from '../assets/garage/garage-car-rally.glb?url&no-inline'
import rallyPicture from '../assets/garage/garage-car-rally-picture.webp?url&no-inline'
import rallyShadow from '../assets/garage/garage-car-rally-shadow.png?url&no-inline'
import muscleModel from '../assets/garage/garage-car-muscle.glb?url&no-inline'
import musclePicture from '../assets/garage/garage-car-muscle-picture.webp?url&no-inline'
import muscleShadow from '../assets/garage/garage-car-muscle-shadow.png?url&no-inline'
import truckModel from '../assets/garage/garage-car-truck.glb?url&no-inline'
import truckPicture from '../assets/garage/garage-car-truck-picture.webp?url&no-inline'
import truckShadow from '../assets/garage/garage-car-truck-shadow.png?url&no-inline'
import domeModel from '../assets/garage/garage-car-dome.glb?url&no-inline'
import domePicture from '../assets/garage/garage-car-dome-picture.webp?url&no-inline'
import domeShadow from '../assets/garage/garage-car-dome-shadow.png?url&no-inline'
import widebodyModel from '../assets/garage/garage-car-widebody.glb?url&no-inline'
import widebodyPicture from '../assets/garage/garage-car-widebody-picture.webp?url&no-inline'
import widebodyShadow from '../assets/garage/garage-car-widebody-shadow.png?url&no-inline'
import type { Engine } from './engine-sound.ts'

/** `kind` is the line above the car's name in the garage.
    `satin` paint has a thin, dull lacquer: light spreads over it instead of drawing sharp lines. */
export type GarageCarModel = { id: string; name: string; kind: string; tint: number; satin?: boolean; engine: Engine; model: string; shadow: string; picture: string }

/** Rooms and profiles keep a car by its place here, so add new ones at the end and raise `carCount` in src/car-bounds.ts.
    Drivers see them in the order of `carsInOrder` below. */
export const garageCars: readonly GarageCarModel[] = [
  { id: 'coupe', name: 'Whiteout', kind: 'Coupe', tint: 0xced2d8,
    engine: { cylinders: 6, idle: 850, top: 4300, lope: .14, pipes: [105, 260], rasp: .4, bright: 900 }, model: coupeModel, shadow: coupeShadow, picture: coupePicture },
  { id: 'hyper', name: 'Voltage', kind: 'Hypercar', tint: 0x074db5,
    engine: { cylinders: 8, idle: 700, top: 3500, lope: .1, pipes: [72, 185], rasp: .3, bright: 620, whistle: 1 }, model: hyperModel, shadow: hyperShadow, picture: hyperPicture },
  { id: 'endurance', name: 'Thunder Seven', kind: 'Endurance classic', tint: 0x7fb4dc,
    engine: { cylinders: 8, idle: 750, top: 3700, lope: .7, pipes: [82, 210], rasp: .42, bright: 850 }, model: enduranceModel, shadow: enduranceShadow, picture: endurancePicture },
  { id: 'wedge', name: 'Razorback', kind: 'Striped wedge', tint: 0xe9eaec,
    engine: { cylinders: 10, idle: 850, top: 3600, lope: .22, pipes: [98, 285], rasp: .34, bright: 1000 }, model: wedgeModel, shadow: wedgeShadow, picture: wedgePicture },
  { id: 'stealth', name: 'Shadowstrike', kind: 'Satin supercar', tint: 0x7d8798, satin: true,
    engine: { cylinders: 6, idle: 750, top: 3900, lope: .3, pipes: [66, 160], rasp: .24, bright: 520 }, model: stealthModel, shadow: stealthShadow, picture: stealthPicture },
  { id: 'classic', name: 'Redline', kind: 'Red classic', tint: 0xbe0208,
    engine: { cylinders: 8, idle: 800, top: 4000, lope: .4, pipes: [95, 235], rasp: .5, bright: 950 }, model: classicModel, shadow: classicShadow, picture: classicPicture },
  { id: 'speedster', name: 'Riptide', kind: 'Open-top', tint: 0x1fb2c0,
    engine: { cylinders: 4, idle: 900, top: 5000, lope: .24, pipes: [115, 300], rasp: .38, bright: 800 }, model: speedsterModel, shadow: speedsterShadow, picture: speedsterPicture },
  { id: 'fin', name: 'Quicksilver', kind: 'Finned racer', tint: 0xb2b8c0,
    engine: { cylinders: 8, idle: 850, top: 4200, lope: .05, pipes: [90, 320], rasp: .32, bright: 1050 }, model: finModel, shadow: finShadow, picture: finPicture },
  { id: 'rally', name: 'Backfire', kind: 'Rally car', tint: 0xf1ebdc,
    engine: { cylinders: 5, idle: 900, top: 4700, lope: .3, pipes: [100, 275], rasp: .5, bright: 900, whistle: .8 }, model: rallyModel, shadow: rallyShadow, picture: rallyPicture },
  { id: 'muscle', name: 'Nightshade', kind: 'Muscle car', tint: 0x6a22b8,
    engine: { cylinders: 8, idle: 650, top: 3300, lope: .8, pipes: [62, 150], rasp: .48, bright: 700 }, model: muscleModel, shadow: muscleShadow, picture: musclePicture },
  { id: 'truck', name: 'Dust Devil', kind: 'Desert pickup', tint: 0xf5b400,
    engine: { cylinders: 6, idle: 700, top: 3400, lope: .35, pipes: [70, 175], rasp: .55, bright: 600 }, model: truckModel, shadow: truckShadow, picture: truckPicture },
  { id: 'dome', name: 'High Roller', kind: 'Race coupe', tint: 0x0b5a36,
    engine: { cylinders: 6, idle: 900, top: 4600, lope: .08, pipes: [110, 290], rasp: .36, bright: 1000 }, model: domeModel, shadow: domeShadow, picture: domePicture },
  { id: 'widebody', name: 'Yellowjacket', kind: 'Wide-body', tint: 0x0d0e10,
    engine: { cylinders: 8, idle: 720, top: 3600, lope: .6, pipes: [76, 200], rasp: .44, bright: 780, whistle: .5 }, model: widebodyModel, shadow: widebodyShadow, picture: widebodyPicture },
]

/** The order drivers see. The first is the car on the home screen, and what a new driver gets. */
const order = ['rally', 'hyper', 'muscle', 'classic', 'truck', 'coupe', 'widebody', 'endurance', 'dome', 'wedge', 'speedster', 'stealth', 'fin']
export const carsInOrder: readonly GarageCarModel[] = order.map(id => garageCars.find(car => car.id === id)!)
