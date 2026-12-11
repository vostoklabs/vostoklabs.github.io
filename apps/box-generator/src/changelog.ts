import type { ChangelogEntry } from '@vostok/ui-kit';

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-11',
    title: 'Easier to open',
    changes: [
      {
        kind: 'fixed',
        text: 'Pocket Sleeve: the sleeve no longer rubs the tray along its bottom edges, and it clicks shut like the Slide Sleeve, so the tray pulls out by its cap.',
      },
      {
        kind: 'fixed',
        text: 'Rugged: the latch flips open when you press the lid down and lift the tab, which is now longer, and it still holds the lid shut.',
      },
      {
        kind: 'changed',
        text: 'Loose and Snug now change the fit by 0.2 mm instead of 0.05 mm, enough to free a box that prints tight.',
      },
    ],
  },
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
