// The words each flat outline opens with while the customer has not typed their own: what someone
// would likely put there (a name on a stocking, "Noel" on a bauble), each one fitting its shape's
// own place at the default size, so every shape's first screen builds clean. They follow the shape
// as its colours do (`samplesOf` in ported-ui.ts); `isSample` in templates.ts knows them all. A line
// break is a new line, as typed. The snowflake tag's is with Laser Studio's (`PORTED_SAMPLES`).
import type { FlatShapeId } from './geometry/flatTypes';

export const FLAT_SAMPLES: Record<FlatShapeId, string> = {
  round: 'Merry\nChristmas',
  scallop: 'Noel',
  heart: 'Mia & Leo',
  'gift-tag': 'Emma',
  bauble: 'Noel',
  teardrop: 'Sophie',
  star: 'Noah',
  // No place for words on these three: a short word goes on a plate of its own.
  'north-star': 'Joy',
  snowflake: 'Noel',
  'snow-crystal': 'Alex',
  tree: 'Noel',
  wreath: 'The Smiths',
  forest: 'Merry Christmas',
  mountains: 'Let it snow',
  village: 'Home for\nChristmas',
  house: 'Home',
  gift: 'Leo',
  bell: 'Joy',
  'candy-cane': 'Sam',
  stocking: 'Mia',
  mitten: 'Ella',
  candle: 'Peace',
  snowman: 'Max',
  gingerbread: 'Lily',
  penguin: 'Finn',
  angel: 'Grace',
};
