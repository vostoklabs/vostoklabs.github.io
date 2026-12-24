import type { ChangelogEntry } from '@vostok/ui-kit';

/*
  The update timeline behind the Updates button.

  Say what changed for the person holding the print, not what changed in the source, and only
  what shipped. Newest first is enforced by date when it renders.
*/
export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-24',
    title: 'A new look, with undo',
    changes: [
      { kind: 'changed', text: 'Every setting now sits in one of seven categories on the left. Your text and the downloads are on the right.' },
      { kind: 'added', text: 'Undo and redo, also on Ctrl+Z and Ctrl+Shift+Z.' },
      { kind: 'added', text: 'Printing without an AMS: choose By hand under Printing, and the 3MF pauses the print where the filament changes.' },
      { kind: 'added', text: 'A message when the font lacks a letter, or the plate would print in separate pieces.' },
      { kind: 'fixed', text: 'A symbol sits level with the letters beside it. Symbol position, under Lettering, moves it up or down.' },
      { kind: 'fixed', text: 'Opening a saved project puts its values on every slider and switch.' },
    ],
  },
  {
    date: '2026-12-12',
    changes: [
      { kind: 'added', text: 'Install the generator as an app, or keep it as one HTML file that works offline.' },
    ],
  },
  {
    date: '2026-10-04',
    changes: [
      { kind: 'added', text: 'Download SVG: the flat keychain for a laser cutter, with cutting and engraving on their own layers.' },
    ],
  },
  {
    date: '2026-07-29',
    title: 'Your own fonts',
    changes: [
      { kind: 'added', text: 'Import your own .ttf or .otf font.' },
      { kind: 'added', text: 'Cyrillic and other alphabets, with a mark on every font that cannot write your text.' },
      { kind: 'added', text: 'Insert symbol: solid symbols that go into the name like letters.' },
    ],
  },
];
