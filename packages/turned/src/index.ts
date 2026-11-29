// Turned shapes that print upright without supports. Pure geometry on manifold-3d: the caller
// hands in the loaded module (`wasm`) and owns every solid it gets back.
export { THREAD, THREAD_RADII, threadRadius, threadRing, threadSolid, threadStub, threadBore } from './thread';
export type { ThreadOptions, StubOptions, BoreOptions } from './thread';
export { BODY, BODY_STYLES, BODY_STYLE_SIZE, BODY_CURVE, bodyOutline, bodyMesh, bodySolid, bodyReport, styleCurve, curveAt, curveFrame, cleanCurve, bodyBase, printsOnNeck, tipPlug, cavityBase } from './body';
export type { BodyStyle, BodyBase, BodyOptions, BodyFinial, BodyOutline, BodyDiagnostics, BodyCurve, ProfilePoint, BodyResolution, BodyRing, BodyMesh, BodyReport, LayerSteps } from './body';
export { RELIEF, RELIEF_PATTERNS, RELIEF_GALLERY, RELIEF_DEFAULTS, RELIEF_RANGE, RELIEF_CONTROLS, RELIEF_PROFILES, reliefPlan, reliefMesh, reliefReach, reliefCavity, reliefStretches, reliefWithCut } from './relief';
export type { ReliefPattern, ReliefMask, ReliefPatch, ReliefOptions, ReliefPlan, ReliefReport, ReliefShell, RibProfile } from './relief';
export { CAGE, cagePlan, cageCutter } from './cage';
export type { CageOptions, CageHole, CagePlan } from './cage';
export { WRAP, wrapHome, wrapLayout, wrapPatches, wrapSolid, plateAround, plateDistance } from './wrap';
export type { WrapLineMetrics, WrapLayoutOptions, WrapPatchOptions, WrapMask, WrapLine, WrapLayout, WrapPlate, Ring } from './wrap';
export { GLUE, gluePieces, glueSolids, glueFloor, glueFrame, glueSagOf, glueSplit, glueFits, localToBody, bodyToPrint } from './glue';
export type { GluePiece, GluePlan, GlueOptions, GlueFrame, GlueSolids, GlueCut, Vec3 } from './glue';
