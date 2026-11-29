import type { ChangelogEntry } from '@vostok/ui-kit';

/*
  The update timeline behind the sidebar's Updates button.

  Every generator gets one, because the question it answers arrives by email for every
  generator: "I reported X — has it been fixed?" Without this, the only honest answer lives
  in a commit log the person asking cannot see.

  Two rules:

    · Say what changed for the person holding the print, not what changed in the source.
      "Lug reach now derives from tuck depth" is a commit message; "a wide shallow box no
      longer gets flaps longer than it is tall" is an update note.

    · Only what SHIPPED. An entry for work that has not reached the deployed app turns the
      one thing this panel is for into a lie.

  Newest first is enforced by date when it renders, so append wherever you like.
*/
export const CHANGELOG: ChangelogEntry[] = [
  {
    date: '2026-11-29',
    changes: [
      { kind: 'added', text: 'Small, Normal and Big for the bauble (50, 65 and 75 mm), one click each above the Size slider. A bauble now opens Small.' },
      { kind: 'added', text: 'Nearly a hundred new Christmas symbols, open right under your logo in Symbols: one click puts one on. See all symbols opens the rest. Symbols can take a colour of their own.' },
      { kind: 'changed', text: 'Dragging your words, a text or a symbol on the bauble follows the mouse at once. Delete takes the one you picked off.' },
      { kind: 'changed', text: 'The hanger\'s hole faces the same way as your words, whichever hanger you choose.' },
      { kind: 'changed', text: 'The Icicle is fuller: widest near its top, a rounded shoulder, then a long even taper to its point.' },
      { kind: 'changed', text: 'Text size only offers sizes your font can print and your ornament can take. Script fonts keep their letters joined.' },
      { kind: 'changed', text: 'The file sets only the brim; everything else is your printer\'s own profile.' },
      { kind: 'fixed', text: 'A symbol can now sit over your words and still download.' },
      { kind: 'fixed', text: 'Smooth, clean edges where a pattern meets the smooth patch or plate under your words.' },
      { kind: 'fixed', text: 'Glue-in: a letter too big to lie flat on the bauble is cut into flat pieces that glue into its slot, instead of being left out.' },
      { kind: 'fixed', text: 'Your logo prints as the import window shows it, and a part too thin to print is made thicker instead of lost.' },
      { kind: 'fixed', text: 'Flat ornaments: drag the hanger where you want it in the 2D view. The family tree\'s hole sits in the middle of its star, four short names fit round the family ring, and the ring takes symbols too.' },
    ],
  },
  {
    date: '2026-11-27',
    title: 'First release',
    changes: [
      { kind: 'added', text: 'A bauble in eleven shapes and eleven deep patterns, your words and Christmas symbols wrapped round it in a second colour, on the pattern, a smooth patch or a plate, and dragged into place with the mouse. It hangs by a hanger that screws into its neck (a ring, a star, a ball, a cushion, a scalloped flower or a bar), a loop that grows out of its top, or a round knob with a hole for a ribbon. All printed upright with no supports.' },
      { kind: 'added', text: 'Flat ornaments in 27 shapes, each opening with words of its own. Your words always fit: a long name makes the ornament bigger or goes on a plate across it. Symbols and more text are raised on them, placed by hand in a 2D view, and each hangs by a loop, a tab or a hole through its knob.' },
      { kind: 'added', text: 'Family designs: a family tree of names, a family ring with the names round its rim, and a snowflake gift tag.' },
      { kind: 'added', text: 'No AMS? Print a bauble in one colour, or print its letters on a plate of their own and glue them into the slots waiting for them in the bauble.' },
      { kind: 'added', text: 'Your own logo, from an SVG or a picture, raised in one colour like a symbol. Surprise me tries another look and keeps your words. Save your design to a file and open it again later, logo and all.' },
    ],
  },
];
