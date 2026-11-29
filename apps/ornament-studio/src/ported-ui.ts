// The controls of the designs ported from Laser Studio (ported/): the names tree, the name ring,
// the crossword and the snowflake tag. Each is a ValueRow keyed by its own setting, so main.ts puts
// them in its `controls` map and one `syncControls` shows them like every other control. This file
// also says which face the Font stop edits for each design, what the words fields are called, and
// which words a design opens with.
import { segmentedControl, sliderRow, stepperRow, filamentRow } from '@vostok/ui-kit';
import {
  CROSSWORD_RANGE,
  CROSSWORD_SHAPE_TILES,
  DEFAULT_SETTINGS,
  GOLD,
  PORTED_SAMPLES,
  RING_RANGE,
  TAG_FLAKE_TILES,
  TAG_RANGE,
  TREE_STYLE_TILES,
  TREE_TOPPER_TILES,
  type OrnamentSettings,
  type TreeStyle,
} from './state';
import { portedDesignOf } from './ported/prepare';
import type { PortedDesign } from './ported/types';
import { FLAT_SAMPLES } from './flat-samples';
import type { FlatShapeId } from './geometry/flatTypes';
import type { TreeTopper } from './ported/namesTree';
import type { CrosswordShape } from './ported/familyCrossword';
import type { FlakeId } from '@vostok/laser/snowflake';

const SWATCHES: [string, string][] = [['Gold', GOLD]];

/** The ported designs' controls. `get` hands over the settings on screen (main.ts replaces the
 *  object on undo); `changed` is the app's one-undo-step-a-pause; `redesign` takes the settings as
 *  they were before a choice that changes the design itself (the tree's style), and ends in
 *  `changed` itself. */
export function portedControls(get: () => OrnamentSettings, changed: () => void, redesign: (was: OrnamentSettings) => void) {
  const set = <K extends keyof OrnamentSettings>(k: K, v: OrnamentSettings[K]) => {
    get()[k] = v;
    changed();
  };
  return {
    // The family tree: a ladder of rungs, or the names themselves stacked into the tree.
    treeStyle: segmentedControl<TreeStyle>({
      variant: 'tiles', columns: 2, size: 'compact', options: TREE_STYLE_TILES, value: DEFAULT_SETTINGS.treeStyle,
      onChange: (v) => {
        const was = { ...get() };
        get().treeStyle = v;
        redesign(was);
      },
    }),
    treeTopper: segmentedControl<TreeTopper>({
      label: 'On top', variant: 'tiles', columns: 3, size: 'compact', options: TREE_TOPPER_TILES, value: DEFAULT_SETTINGS.treeTopper,
      onChange: (v) => set('treeTopper', v),
    }),
    // The name ring
    ringSize: sliderRow({
      label: 'Size', min: RING_RANGE.sizeMin, max: RING_RANGE.sizeMax, step: 1, unit: 'mm', value: DEFAULT_SETTINGS.ringSize,
      help: 'How wide the ring is.',
      onInput: (v) => set('ringSize', v),
    }),
    // The crossword
    crosswordShape: segmentedControl<CrosswordShape>({
      variant: 'tiles', columns: 2, size: 'compact', options: CROSSWORD_SHAPE_TILES, value: DEFAULT_SETTINGS.crosswordShape,
      onChange: (v) => set('crosswordShape', v),
    }),
    crosswordSize: sliderRow({
      label: 'Size', min: CROSSWORD_RANGE.sizeMin, max: CROSSWORD_RANGE.sizeMax, step: 1, unit: 'mm', value: DEFAULT_SETTINGS.crosswordSize,
      help: 'How wide it is. More names need more room.',
      onInput: (v) => set('crosswordSize', v),
    }),
    crosswordLayout: stepperRow({
      label: 'Layout', min: CROSSWORD_RANGE.layoutMin, max: CROSSWORD_RANGE.layoutMax, step: 1, value: DEFAULT_SETTINGS.crosswordLayout,
      help: 'Another way to cross the names.',
      onInput: (v) => set('crosswordLayout', v),
    }),
    // The snowflake tag
    tagFlake: segmentedControl<FlakeId>({
      variant: 'tiles', columns: 3, size: 'compact', options: TAG_FLAKE_TILES, value: DEFAULT_SETTINGS.tagFlake,
      onChange: (v) => set('tagFlake', v),
    }),
    tagWidth: sliderRow({
      label: 'Width', min: TAG_RANGE.widthMin, max: TAG_RANGE.widthMax, step: 1, unit: 'mm', value: DEFAULT_SETTINGS.tagWidth,
      onInput: (v) => set('tagWidth', v),
    }),
    tagHeight: sliderRow({
      label: 'Height', min: TAG_RANGE.heightMin, max: TAG_RANGE.heightMax, step: 1, unit: 'mm', value: DEFAULT_SETTINGS.tagHeight,
      help: 'Top to the bottom edge; the snowflake hangs below it.',
      onInput: (v) => set('tagHeight', v),
    }),
    // Colours
    ringBaseColor: filamentRow({ label: 'Background', value: DEFAULT_SETTINGS.ringBaseColor, extra: SWATCHES, onChange: (hex) => set('ringBaseColor', hex) }),
    ringFrameColor: filamentRow({ label: 'Rim', value: DEFAULT_SETTINGS.ringFrameColor, extra: SWATCHES, onChange: (hex) => set('ringFrameColor', hex) }),
    ringNameColor: filamentRow({ label: 'Name', value: DEFAULT_SETTINGS.ringNameColor, extra: SWATCHES, onChange: (hex) => set('ringNameColor', hex) }),
    crosswordBaseColor: filamentRow({ label: 'Background', value: DEFAULT_SETTINGS.crosswordBaseColor, extra: SWATCHES, onChange: (hex) => set('crosswordBaseColor', hex) }),
    crosswordFrameColor: filamentRow({ label: 'Frame', value: DEFAULT_SETTINGS.crosswordFrameColor, extra: SWATCHES, onChange: (hex) => set('crosswordFrameColor', hex) }),
    crosswordTilesColor: filamentRow({ label: 'Tiles', value: DEFAULT_SETTINGS.crosswordTilesColor, extra: SWATCHES, onChange: (hex) => set('crosswordTilesColor', hex) }),
    tagBaseColor: filamentRow({ label: 'Tag', value: DEFAULT_SETTINGS.tagBaseColor, extra: SWATCHES, onChange: (hex) => set('tagBaseColor', hex) }),
    tagNameColor: filamentRow({ label: 'Name', value: DEFAULT_SETTINGS.tagNameColor, extra: SWATCHES, onChange: (hex) => set('tagNameColor', hex) }),
  };
}

export type PortedControls = ReturnType<typeof portedControls>;

/** The setting the Font stop edits: the design's own face, or the app's. The crossword's tiles
 *  keep their heavy face (a thinner one loses its letter gaps); its family name is the one chosen. */
export type FontKey = 'font' | 'treeFont' | 'ringFont' | 'crosswordBandFont' | 'tagFont';
export function fontKeyOf(s: OrnamentSettings): FontKey {
  switch (portedDesignOf(s)) {
    case 'names-tree':
      return 'treeFont';
    case 'name-ring':
      return 'ringFont';
    case 'crossword':
      return 'crosswordBandFont';
    case 'snowflake-tag':
      return 'tagFont';
    default:
      return 'font';
  }
}

/** The words fields' names for each design: the words (one name, for a design that writes one),
 *  and the names box. */
export function wordLabels(d: PortedDesign | null): { line1: string; names: string } {
  switch (d) {
    case 'name-ring':
      return { line1: 'Name in the middle', names: 'Names round the rim' };
    case 'crossword':
      return { line1: 'Family name', names: 'Names, one a line' };
    case 'snowflake-tag':
      return { line1: 'Name', names: 'One a line' };
    // The tree's names share the Text stop with nothing to head them: the label says what they are.
    default:
      return { line1: 'Words', names: 'Names, one a line' };
  }
}

/** The words a kind or design opens with: a ported design its Laser Studio samples, a flat outline
 *  its own (`FLAT_SAMPLES`), the rest the first screen's. */
export function samplesOf(s: Pick<OrnamentSettings, 'kind' | 'treeStyle' | 'flatShape'>): { line1: string; names: string; year: string } {
  const d = portedDesignOf(s);
  const own = d ? PORTED_SAMPLES[d] : {};
  const flat = !d && s.kind === 'flat' ? FLAT_SAMPLES[s.flatShape as FlatShapeId] : undefined;
  return {
    line1: own.line1 ?? flat ?? DEFAULT_SETTINGS.line1,
    names: own.names ?? DEFAULT_SETTINGS.names,
    year: own.year ?? DEFAULT_SETTINGS.year,
  };
}

/**
 * After a change of kind or design: every words field still holding a sample (nobody typed it) takes
 * the new design's sample, so a name ring never opens with "Merry Christmas 2026" in its middle.
 * `isSample` says whether a value is one of the samples.
 */
export function followSamples(s: OrnamentSettings, isSample: (field: 'line1' | 'names', value: string) => boolean): void {
  const next = samplesOf(s);
  if (isSample('line1', s.line1)) s.line1 = next.line1;
  if (isSample('names', s.names)) s.names = next.names;
}
