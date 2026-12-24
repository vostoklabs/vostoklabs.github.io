import type { ChangelogEntry } from '@vostok/ui-kit';

/*
  The update timeline behind the Updates button.

  Say what changed for the person holding the print, not what changed in the source, and only
  what shipped. Newest first is enforced by date when it renders.
*/
export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-24',
    title: 'A new look, with everything in its place',
    changes: [
      { kind: 'changed', text: 'Every setting now sits in one of seven categories on the left. Your picture, SVG or text and the download are on the right.' },
      { kind: 'changed', text: 'Open Colors, Raise or Magnet and click the model to recolor a shape, lift a color or place a magnet.' },
      { kind: 'changed', text: 'Pictures are traced for the size of your magnet: small text comes out clearer, and what is too small to print is left out.' },
      { kind: 'added', text: 'Adjust image: crop and tune your picture again at any time, without importing it twice.' },
      { kind: 'fixed', text: 'Pockets for block magnets have square corners, so the magnet goes all the way in.' },
      { kind: 'fixed', text: 'Colors from an SVG file are the ones in the file. They came out too dark.' },
      { kind: 'fixed', text: 'Opening a saved project brings back the shapes you recolored.' },
      { kind: 'fixed', text: 'A magnet slider keeps its magnets where you drag them.' },
      { kind: 'fixed', text: 'Undo also brings back the number of colors, the smoothing and the text.' },
    ],
  },
  {
    date: '2026-12-12',
    changes: [
      { kind: 'added', text: 'Install the generator as an app, or keep it as one HTML file that works offline.' },
    ],
  },
];
