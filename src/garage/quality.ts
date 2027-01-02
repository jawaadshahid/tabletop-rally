// How good a picture the Garage Shed and the Living Room draw, and who gets their lighter pictures. By itself, so that one room's page does
// not bring the other's renderer with it.

/** 'high' is for desktops, 'phone' for touch screens, and 'low' for a phone that cannot keep 'phone' smooth. */
export type GarageQuality = 'high' | 'phone' | 'low'

/** What the page asks for with ?quality=, or what suits the screen. */
export function garageQuality(): GarageQuality {
  const value = new URLSearchParams(location.search).get('quality')
  return value === 'low' || value === 'phone' || value === 'high' ? value : matchMedia('(pointer: coarse)').matches ? 'phone' : 'high'
}

/** A phone is too small to show all of the detail in a room's pictures, and has smaller ones. A tablet is not. */
export const smallPictures = (quality: GarageQuality) => quality !== 'high' && Math.min(screen.width, screen.height) < 600
