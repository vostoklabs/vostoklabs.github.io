import type { ChangelogEntry } from '@vostok/ui-kit';

export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-12-15',
    title: 'Depth, face-up lids & a calmer start',
    changes: [
      {
        kind: 'added',
        text: 'Depth: choose how deep the pattern, text and pictures go into the lid, for colors that need more layers to cover.',
      },
      {
        kind: 'added',
        text: 'Slide Lid: "Print lid face up" on the Style tab lays the lid top side up on the plate.',
      },
      {
        kind: 'changed',
        text: 'Slide Lid: the switch for the grooves on its lid is now called "Thumb grooves". Off, your lid design gets that space.',
      },
      {
        kind: 'changed',
        text: 'The box pictures on the first step turn slowly and smoothly, so each is easier to make out.',
      },
      {
        kind: 'fixed',
        text: 'Typing a percentage such as 100% into Pattern size, Divider height or an icon\'s Size jumped to the top of the range. It now takes what you typed.',
      },
    ],
  },
  {
    date: '2026-12-11',
    title: 'Easier lids & patterns underneath',
    changes: [
      {
        kind: 'added',
        text: 'Pattern on top and bottom: the lid pattern can also go on the face the box stands on.',
      },
      {
        kind: 'changed',
        text: 'Pocket Sleeve opens more easily: a little more room and a gentler click.',
      },
      {
        kind: 'changed',
        text: 'Slim Slide: a gentler click, and eight soft ribs at the open end of each side in place of the sharp grips.',
      },
      {
        kind: 'changed',
        text: 'Deep Rugged stands on a flat bottom.',
      },
    ],
  },
  {
    date: '2026-12-11',
    title: 'Better 3MF files',
    changes: [
      {
        kind: 'added',
        text: 'The 3MF carries a picture of your box, so Bambu Studio and your file browser show what is inside.',
      },
      {
        kind: 'changed',
        text: 'A box whose lid prints apart from the body comes as two objects, so each can be moved or printed on its own. Hinged boxes stay one piece.',
      },
      {
        kind: 'fixed',
        text: 'A box too big for one plate put both pieces on the first plate, one on top of the other. Each piece now has a plate of its own.',
      },
    ],
  },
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
