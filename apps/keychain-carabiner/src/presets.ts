import type { SetSettings } from './state';

/*
  The starter presets, as data: main.ts draws the buttons, and the test reads the same list to
  check that every symbol and shape a preset names exists.
*/

export interface Preset {
  name: string;
  /** The shape whose silhouette stands for it on the button. */
  icon: string;
  hint: string;
  patch: Partial<SetSettings>;
}

export const PRESETS: Preset[] = [
  {
    name: 'Classic clip',
    icon: 'oval',
    hint: 'An oval hook on a swivel, three round links, a heart on the face. Amber, pink and aqua.',
    patch: {},
  },
  {
    name: 'Charm dangle',
    icon: 'squircle',
    hint: 'A rounded-square hook with a crown, four links, and a heart charm with a paw cut through it. Mint, plum and cream.',
    // A heart charm rather than a flower: a flower's petals are too narrow to keep a wall round
    // a cut symbol at ANY size — measured, every ratio from 22/9 to 28/13 warned.
    patch: {
      hookShape: 'squircle', icon: 'crown', iconSize: 10,
      linkCount: 4, linkShape: 'circle',
      charm: true, charmMount: 'chain', charmShape: 'heart', charmSize: 26,
      charmIcon: 'pets', charmIconSize: 10, charmIconStyle: 'cut',
      hookColor: [126, 214, 169], iconColor: [74, 52, 96], linkColor: [255, 238, 190], charmColor: [255, 122, 109],
    },
  },
  {
    name: 'Print in place',
    icon: 'teardrop',
    hint: 'A teardrop hook on a fat swivel, and 20 mm oval links that come off the bed already joined. No symbol.',
    // The hook is 6 mm thick because a 3.4 mm stem needs it — below that the
    // builder thins the stem and says so, which is a warning on arrival. The bar is not set
    // here: `fitPip` takes it down to the widest that prints at 20 mm (3.0).
    patch: {
      mode: 'pip', pipLinkAspect: 'oval', pipLinkSize: 20, pipLinkThick: 6,
      hookShape: 'teardrop', icon: '', attach: 'swivel', swivelStem: 3.4, hookThick: 6,
      hookColor: [82, 92, 112], linkColor: [206, 214, 228],
    },
  },
  {
    name: 'Just the hook',
    icon: 'dring',
    hint: 'A carabiner and one connector ring — no chain, no charm. Red and cream.',
    patch: {
      hookShape: 'dring', attach: 'loop', linkCount: 0, connectorRings: 1,
      icon: 'bolt', iconSize: 13,
      hookColor: [232, 93, 74], iconColor: [255, 240, 214], linkColor: [206, 214, 228],
    },
  },
];
