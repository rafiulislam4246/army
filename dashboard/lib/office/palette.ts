// M14 office: interior material tokens. The ONE place non-brand colour lives.
//
// The dashboard chrome uses only the Nexxorex CSS variables (--nx-*). The office
// interior is a physical room, though, and a wood floor, a plant and a sofa cannot
// be drawn in brand purple without the room stopping reading as a room. So the
// interior's materials are named here, once, as material tokens, and every
// component that draws the room imports them from this module. No component
// carries a raw colour of its own.
//
// What is NOT here, on purpose: anything that carries meaning. People's shirts
// (by role), the chamber lamp (open ask / risky ask), monitor glow (working), the
// "sent back" stamp and the bubbles all read the brand CSS variables at runtime
// (see useBrandColours in components/office/brand.ts), so state colour has exactly
// one source, globals.css.
//
// Values adapted from Agent Office 3D's "office" theme (MIT, vitormenoli/agent-office-3d,
// src/office/materials.ts), warmed toward the Nexxorex ink so the room sits on the
// dashboard's ground instead of on grey.

export const MATERIAL = {
  // floor and slab
  floorWood: '#c49a6c',
  floorWoodAlt: '#b88c5e',
  slab: '#1d1233',
  slabEdge: '#2a1b47',
  trimWalnut: '#8b5e3f',

  // woods
  oak: '#d8b58a',
  oakLight: '#e6cba4',
  walnut: '#8b5e3f',
  walnutDark: '#5f3f2b',
  // r5-ceo-walls: the CEO room's own walls, a deeper walnut than the desk so the
  // enclosure reads apart from the furniture inside it
  ceoPanel: '#6b4630',
  ceoTrim: '#3d281b',

  // walls
  wall: '#ece6db',
  wallWarm: '#e4d9c8',
  wallLeft: '#d9d2e6',
  wallCap: '#2b2440',

  // metal, plastic, screens
  graphite: '#2b2f2c',
  graphiteSoft: '#3b403c',
  charcoal: '#1d201e',
  metal: '#a9b0ad',
  plasticWhite: '#f2f1ec',
  screenOff: '#0d100e',
  glass: '#cfe3ea',
  frosted: '#dfe8e1',
  windowSky: '#bcd8ec',

  // soft furnishings
  sofa: '#4e7f78',
  sofaDark: '#3b625d',
  rug: '#f4eee2',
  rugBorder: '#8fa98c',
  chair: '#3b403c',
  cushion: '#dba744',
  ceramic: '#f4eee2',
  terracotta: '#c7714d',

  // plants
  foliage: ['#5f8f5a', '#6f9e5f', '#4f7d4f', '#7fae6a'] as const,
  pot: '#c7714d',

  // books on the shelf
  books: ['#c7714d', '#dba744', '#4e7f78', '#8fa98c', '#e8a99a', '#3b403c', '#f4eee2'] as const,

  // people: skin and hair tones (shirts are brand, by role)
  skin: ['#f1c7a5', '#d9a47e', '#a8714e', '#7a4f36'] as const,
  hair: ['#2b1d14', '#5a3a22', '#1d1814', '#8a5a3a', '#c9a36b'] as const,
  trousers: '#2b2440',
  paper: '#fbfaf6',
} as const

export type MaterialKey = keyof typeof MATERIAL
