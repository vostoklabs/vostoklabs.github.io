// The shelf's image tracer and SVG reader, handed on for your logo (`logo.ts`). Plain JavaScript
// on purpose: the tracer's own source is not written for this app's `noUncheckedIndexedAccess`,
// so the type checker reads `logo-trace.d.ts` here instead of following into it.
export { describeSvg, loadFileToImage, parseSvg, processImage } from '@vostok/laser/trace';
