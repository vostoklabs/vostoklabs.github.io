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
      { kind: 'changed', text: 'Every setting now sits in one of nine categories on the left, with the designs first. Your text and the download are on the right.' },
      { kind: 'added', text: 'Undo, redo and Reset. Undo is also on Ctrl+Z, redo on Ctrl+Shift+Z.' },
      { kind: 'added', text: 'Every problem with a sign is shown, each with what to do about it.' },
      { kind: 'fixed', text: 'A download right after a change is always the sign you just made.' },
      { kind: 'fixed', text: 'A plate size of your own grows when the text, a frame or a panel needs more room, so letters no longer hang over the edge.' },
      { kind: 'fixed', text: 'A sign is turned to fit the build plate you picked, not always a 256 mm one.' },
    ],
  },
  {
    date: '2026-12-12',
    changes: [
      { kind: 'added', text: 'Install the generator as an app, or keep it as one HTML file that works offline.' },
    ],
  },
];
