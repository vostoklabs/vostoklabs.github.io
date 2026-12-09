// @vostok/laser — the engine under every laser tool: what a cut file is made of and how to
// make one.
//
// Ops, rings, 2D CSG, blanks, keyring, text, the family-names tree, the spinner ring, Christmas
// outlines, burn palette and materials. Units are
// millimetres, Y up, throughout. The image tracer is `@vostok/trace`.

export type { Op, Shapes, Keyring, KeychainParams } from './types';
export { DEFAULT_KEYRING } from './types';

export { OPS, OP_ORDER, type OpSpec } from './ops';

export {
  signedArea,
  bboxOf,
  cancelCoincidentRings,
  mapShapes,
  centreShapes,
  placeShapes,
  mirrorX,
  simplifyRing,
  circleRing,
  filletRing,
  roundedRectRing,
  teardropRing,
  dogTagRing,
  type Pt,
  type Box,
} from './rings';

export {
  withScope,
  toCS,
  fromCS,
  csOf,
  ringsOf,
  offsetShapes,
  unionShapes,
  subtractShapes,
  intersectShapes,
  applyKeyring,
  buildKeychainProfile,
  type Keep,
} from './csg2d';

export {
  BLANKS,
  CATEGORY_LABELS,
  blankById,
  cornerLabel,
  buildBlank,
  blankThumb,
  blankSilhouette,
  shapesSilhouette,
  polygonRing,
  starRing,
  ellipseRing,
  heartRing,
  lugRing,
  textBoxOf,
  carrotRootRing,
  carrotLeaves,
  fishBodyRing,
  fishExtras,
  cloudRing,
  eggRing,
  bowKnotRing,
  bowLoops,
  catEars,
  bunnyEars,
  bearEars,
  dogEars,
  faceMarks,
  blankDetail,
  strokeRing,
  seamArc,
  roundPolygonRing,
  footballLaces,
  basketballSeams,
  soccerSeams,
  baseballSeams,
  tennisSeam,
  houseChimneyRing,
  houseChimneyExtras,
  houseDoorWindows,
  baubleRing,
  baubleStripes,
  treeRing,
  treeApexBoss,
  snowflakeHubRing,
  snowflakeArms,
  scallopDiscRing,
  shieldRing,
  swingTagRing,
  ribbonRing,
  pennantRing,
  leafRing,
  type DetailSpec,
  type BlankDef,
  type BlankParams,
  type BlankCategory,
  type HoleSide,
} from './blanks';

export { edgePoint, holeCentre, nearestEdge } from './keyring';

export {
  layoutFamilyTree,
  weldFamilyTree,
  splitName,
  DEFAULT_FAMILY_TREE,
  MIN_TREE_BAR,
  TREE_BRIDGE,
  type TreeShaper,
  type FamilyTreeOptions,
  type FamilyTreeLayout,
  type TreeRow,
  type TreeNote,
  type WeldedTree,
} from './familyTree';

export {
  buildSpinner,
  spinnerBody,
  spinnerRing2d,
  sweptHull,
  DEFAULT_SPINNER,
  PIVOT_BASE,
  PIVOT_TIP,
  PIVOT_HEIGHT,
  POLE_PAD,
  MIN_RING_WIDTH,
  type SpinnerOptions,
  type Spinner,
  type SpinnerMesh,
} from './spinner';

export {
  buildChristmasShape,
  CHRISTMAS_SHAPES,
  MIN_FEATURE,
  type ChristmasShape,
  type ChristmasShapeId,
} from './christmasShapes';

export { buildText, buildSymbol, islandsFromContours, DEFAULT_TEXT, type TextParams } from './text';

export { burnStyle, type BurnStyle } from './burn';
export { MATERIALS, materialById, SHEET_PRESETS, presetById, type Material, type SheetPreset } from './sheets';
