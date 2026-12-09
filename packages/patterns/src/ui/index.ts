// @vostok/patterns/ui — the DOM half: the pattern gallery (Pattern Monster's picker in the
// house chrome), the card painter, the preview row an app puts in its settings panel, and the
// chooser: a grid of patterns to pick from in the panel itself, and the "All patterns" window.
// Built on @vostok/ui-kit; the engine itself (`@vostok/patterns`) stays DOM-free.
export {
  openPatternGallery,
  paintPattern,
  patternTitle,
  loadPatternLibrary,
  tileMeta,
  TILE_INDEX,
  type TileMeta,
  type PatternGalleryOptions,
} from './gallery';
export { patternChooser, NO_PATTERN, type PatternChooserOptions, type PatternChooserHandle } from './chooser';
export { openPatternLibrary, patternLibraryCategories, searchPatterns, type PatternLibraryOptions } from './library';
export { patternRow, type PatternRowOptions, type PatternRowHandle } from './row';
