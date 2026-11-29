// The designs ported from Laser Studio, from the settings to the worker's request: which design
// the settings ask for, the faces it needs, its layout (made here, where the faces live), and
// every problem the customer must hear about before anything is built. No DOM: the screen, the
// node test and the picture scripts all run this path.
import type { Diagnostic } from '@vostok/ui-kit';
import { minCapOf } from '../prepare';
import { holderOf } from '../prepareFlat';
import { crosswordColours, namesOf, oneLineOf, ringColours, symbolsColourOf, TAG_RANGE, tagColours, treeColours, type OrnamentSettings } from '../state';
import type { Face } from '../words';
import { crosswordNames, layoutFamilyCrossword } from './familyCrossword';
import { layoutNameRing } from './nameRing';
import { layoutNamesTree } from './namesTree';
import { layoutSnowflakeTag } from './snowflakeTag';
import type { FlatSymbolIn } from '../geometry/flatTypes';
import type { PortedDesign, PortedLayout, PortedRequest } from './types';

/** The rim names' face on the name ring: Laser Studio sets them in a light sans at 3 mm, which no
 *  nozzle draws; this is a clean sans whose strokes are 0.8 mm at 5 mm capitals. */
export const RIM_FONT = 'secular-one';

/**
 * The design the settings ask for, or null when they ask for one of the app's own: the family
 * tree in its Names style, the name ring, the crossword, the snowflake tag among the flat shapes.
 * It reads the kinds and the shape id the screen offers them under ('ring', 'crossword',
 * 'snowflake-tag').
 */
export function portedDesignOf(s: { kind: string; treeStyle: string; flatShape: string }): PortedDesign | null {
  if (s.kind === 'tree') return s.treeStyle === 'names' ? 'names-tree' : null;
  if (s.kind === 'ring') return 'name-ring';
  if (s.kind === 'crossword') return 'crossword';
  if (s.kind === 'flat' && s.flatShape === 'snowflake-tag') return 'snowflake-tag';
  return null;
}

/** The faces a design needs loaded before `preparePorted`. */
export function portedFontsOf(design: PortedDesign, s: OrnamentSettings): string[] {
  switch (design) {
    case 'names-tree':
      return [s.treeFont];
    case 'name-ring':
      return [s.ringFont, RIM_FONT];
    case 'crossword':
      return [s.crosswordFont, s.crosswordBandFont];
    case 'snowflake-tag':
      return [s.tagFont];
  }
}

export interface PreparedPorted {
  design: PortedDesign;
  layout: PortedLayout;
  diagnostics: Diagnostic[];
  /** What the engine changed, for the status line. */
  notes: string[];
}

const glyphsMissing = (): Diagnostic => ({
  level: 'error',
  code: 'glyphs',
  message: 'This font cannot write some of these letters',
  fix: 'Choose a font without a mark, or change the words.',
});

const refuse = (code: string, message: string, fix: string): Diagnostic => ({ level: 'error', code, message, fix });

/**
 * The design laid out from the settings. `faceOf` hands over a loaded face (`portedFontsOf` says
 * which); `supports(font, text)` says whether a face can write the text.
 */
export function preparePorted(design: PortedDesign, s: OrnamentSettings, faceOf: (fontId: string) => Face, supports: (fontId: string, text: string) => boolean): PreparedPorted {
  const diagnostics: Diagnostic[] = [];
  const notes: string[] = [];
  const check = (font: string, text: string) => {
    if (text && !supports(font, text) && !diagnostics.some((d) => d.code === 'glyphs')) diagnostics.push(glyphsMissing());
  };
  const names = namesOf(s);
  // One name: the words' lines joined by a space (the words field takes line breaks).
  const line1 = oneLineOf(s);
  const year = s.year.normalize('NFC').trim();

  if (design === 'names-tree') {
    const face = faceOf(s.treeFont);
    if (!names.length) diagnostics.push(refuse('names', 'No names yet', 'Type the names in Text, one a line.'));
    check(s.treeFont, names.join('').toLocaleUpperCase() + year);
    const c = treeColours(s);
    const out = layoutNamesTree({ names, year, width: s.treeWidth, topper: s.treeTopper, face, minCap: minCapOf(face), thickness: s.thickness, colours: { names: c.names, star: c.star, year: c.year } });
    if (out.dropped) notes.push(`Only the first ${names.length - out.dropped} names are used`);
    if (names.length === 1) notes.push('Made for two or more names');
    notes.push(...out.notes);
    return { design, layout: out.layout, diagnostics, notes };
  }

  if (design === 'name-ring') {
    const centreFace = faceOf(s.ringFont);
    const rimFace = faceOf(RIM_FONT);
    check(s.ringFont, line1);
    check(RIM_FONT, names.join('').toLocaleUpperCase());
    const c = ringColours(s);
    const out = layoutNameRing({ diameter: s.ringSize, centre: line1, names, centreFace, centreMinCap: minCapOf(centreFace), rimFace, rimMinCap: minCapOf(rimFace), colours: { frame: c.frame, name: c.name } });
    if (out.refused.includes('rim')) diagnostics.push(refuse('ring-names', 'Too many names for the rim', 'Use fewer or shorter names, or make the ornament bigger.'));
    if (out.refused.includes('centre')) diagnostics.push(refuse('ring-centre', 'The name is too long to print at this size', 'Shorten the name, or make the ornament bigger.'));
    if (out.dropped) notes.push(`Only the first ${names.length - out.dropped} names go round the rim`);
    return { design, layout: out.layout, diagnostics, notes };
  }

  if (design === 'crossword') {
    const tileFace = faceOf(s.crosswordFont);
    const bandFace = faceOf(s.crosswordBandFont);
    const list = crosswordNames(names);
    if (!list.names.length) diagnostics.push(refuse('names', 'No names yet', 'Type the names in Text, one a line.'));
    check(s.crosswordFont, list.names.join('') + year);
    check(s.crosswordBandFont, line1);
    const c = crosswordColours(s);
    const out = layoutFamilyCrossword({
      shape: s.crosswordShape,
      size: s.crosswordSize,
      names: list.names,
      familyName: line1,
      year,
      layout: s.crosswordLayout,
      tileFace,
      tileMinCap: minCapOf(tileFace),
      bandFace,
      bandMinCap: minCapOf(bandFace),
      colours: { frame: c.frame, tiles: c.tiles },
    });
    if (out.refused.includes('tiles')) diagnostics.push(refuse('crossword-tiles', 'The tiles are too small for their letters', 'Use fewer or shorter names, or make the ornament bigger.'));
    if (out.refused.includes('band')) diagnostics.push(refuse('crossword-band', 'The family name is too long for the band', 'Shorten the family name or the year, or make the ornament bigger.'));
    for (const w of list.cut) notes.push(`${w} cut to its first 14 letters`);
    if (list.dropped) notes.push(`Only the first ${list.names.length} names are used`);
    for (const st of out.strays) notes.push(st.repeat ? `${st.word} is in the list twice: the second sits under the board` : `${st.word} shares no letter with the others: it sits under the board`);
    return { design, layout: out.layout, diagnostics, notes };
  }

  const face = faceOf(s.tagFont);
  check(s.tagFont, line1);
  const tagAt = (width: number) => layoutSnowflakeTag({ width, height: s.tagHeight, flake: s.tagFlake, name: line1, face, minCap: minCapOf(face), colours: { name: tagColours(s).name } });
  let out = tagAt(s.tagWidth);
  // Too long at the least letters: the tag grows wider by itself, the least whole millimetre up to
  // its widest that takes the name (fixes 1); the Width slider keeps the customer's number.
  if (out.refused && s.tagWidth < TAG_RANGE.widthMax) {
    const widest = tagAt(TAG_RANGE.widthMax);
    if (!widest.refused) {
      let lo = s.tagWidth;
      let hi: number = TAG_RANGE.widthMax;
      out = widest;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        const o = tagAt(mid);
        if (o.refused) lo = mid;
        else [hi, out] = [mid, o];
      }
      notes.push(`Made ${hi} mm wide to fit the name`);
    }
  }
  if (out.refused) diagnostics.push(refuse('tag-name', 'The name is too long to print on this tag', 'Shorten the name.'));
  else if (out.shrunk) notes.push('Name made smaller to fit');
  return { design, layout: out.layout, diagnostics, notes };
}

/** The base's name in the slicer and its colour, per design. */
function baseOf(design: PortedDesign, s: OrnamentSettings): { name: string; colour: string } {
  switch (design) {
    case 'names-tree':
      return { name: 'Tree', colour: treeColours(s).base };
    case 'name-ring':
      return { name: 'Backer', colour: ringColours(s).base };
    case 'crossword':
      return { name: 'Backer', colour: crosswordColours(s).base };
    case 'snowflake-tag':
      return { name: 'Tag', colour: tagColours(s).base };
  }
}

/** The worker's request: the layout, the base, and the flat piece's own numbers and holder. The
 *  Family ring takes symbols (`flatSymbolsOf` loads their drawings), raised in its name's colour. */
export function portedRequestOf(s: OrnamentSettings, prep: PreparedPorted, seeds: PortedRequest['seeds'], symbols: FlatSymbolIn[] = []): PortedRequest {
  return {
    layout: prep.layout,
    base: baseOf(prep.design, s),
    thickness: s.thickness,
    hanger: s.flatHanger,
    holder: holderOf(s),
    raise: s.raise,
    seeds,
    ...(prep.design === 'name-ring' ? { symbols, symbolColour: symbolsColourOf(s) } : {}),
  };
}
