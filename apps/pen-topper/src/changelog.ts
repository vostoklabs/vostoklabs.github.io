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
      { kind: 'changed', text: 'Every setting now sits in one of seven categories on the left. Your text and Download are on the right.' },
      { kind: 'added', text: 'Undo and redo, also on Ctrl+Z and Ctrl+Shift+Z.' },
      { kind: 'added', text: 'Printing without an AMS: the 3MF now pauses the print by itself where the filament changes.' },
      { kind: 'changed', text: 'A set of names follows every change you make to the design, and you can cancel it while it is being made.' },
      { kind: 'fixed', text: 'A symbol sits level with the letters beside it. Symbol position, under Lettering, moves it up or down.' },
      { kind: 'fixed', text: 'A set opens in your slicer as one object for each name, with its colors together.' },
      { kind: 'fixed', text: 'Three or four grip ribs in a hex hole now hold the pencil from all round, not from one side.' },
      { kind: 'fixed', text: 'Engraved letters no longer cut into the pen hole: the block gets thicker to make room for them.' },
    ],
  },
  {
    date: '2026-12-12',
    changes: [
      { kind: 'added', text: 'Install the generator as an app, or keep it as one HTML file that works offline.' },
    ],
  },
];
