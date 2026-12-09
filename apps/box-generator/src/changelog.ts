import type { ChangelogEntry } from '@vostok/ui-kit';

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-09',
    title: 'Custom sections, undo/redo & guided setup',
    changes: [
      {
        kind: 'added',
        text: 'Custom divider layout mode: open the 2D Sections plan to drag dividers, split or remove compartments, and type exact section sizes alongside the default Columns × Rows grid.',
      },
      {
        kind: 'added',
        text: 'Undo and Redo buttons (plus Ctrl+Z / Ctrl+Shift+Z) across all box, lid, and compartment edits.',
      },
      {
        kind: 'added',
        text: 'Guided creation wizard with pre-rendered rotating box previews, hover-to-open animations, stock or exact sizing, and an optional quick tour.',
      },
    ],
  },
  {
    date: '2026-12-07',
    title: 'Initial release',
    changes: [
      {
        kind: 'added',
        text: 'Ten print-ready box architectures: Open Tray, Simple Lid, Drop-In Lid, Compact EDC Slide, Rail Slide, Rounded & Squared Pillboxes, Rugged Case, Max-Volume Rugged, and Sleek Hinged Box.',
      },
      {
        kind: 'added',
        text: 'Inside & outside sizing (mm / in), internal compartment grids, and face-down lid customization with 330+ patterns, 257 fonts, symbols, SVGs, and multi-colour image tracing.',
      },
    ],
  },
];
