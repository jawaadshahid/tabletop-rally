// Which rooms have a road of their own for their task or their boss, besides the Study (layouts.ts). One file a room, in layouts/.
import type { CourseId } from '../route.ts'
import type { RoomLayouts } from './layouts.ts'
import { bathroomLayouts } from './layouts/bathroom.ts'
import { beachLayouts } from './layouts/beach.ts'
import { bedroomLayouts } from './layouts/bedroom.ts'
import { gardenLayouts } from './layouts/garden.ts'
import { garageLayouts } from './layouts/garage.ts'
import { kitchenLayouts } from './layouts/kitchen.ts'
import { nurseryLayouts } from './layouts/nursery.ts'
import { supermarketLayouts } from './layouts/supermarket.ts'

export const roomLayouts: Partial<Record<CourseId, RoomLayouts>> = {
  bedroom: bedroomLayouts, nursery: nurseryLayouts, bathroom: bathroomLayouts, kitchen: kitchenLayouts, garage: garageLayouts, garden: gardenLayouts, supermarket: supermarketLayouts, beach: beachLayouts,
}
