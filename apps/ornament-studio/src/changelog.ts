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
