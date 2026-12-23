// The three fits a customer chooses from, in the numbers the parts take: `postSolid` and
// `socketCutter` (switch-kit.ts), `blockPocket` and `capBlank` (key-parts.ts). Up is looser for
// both. 0.20 mm opens the cross hole by a fifth of a millimetre, a step a print can be felt to
// change by; 2 % widens the switch pocket by about 0.3 mm across (0.16 mm a wall).

export type FitTable = Readonly<Record<'looser' | 'standard' | 'snugger', number>>;

/** Switch stem fit, in millimetres. */
export const TOP_FIT_MM: FitTable = { looser: 0.2, standard: 0, snugger: -0.2 };

/** Switch pocket fit, in percent. */
export const POCKET_FIT_PCT: FitTable = { looser: 2, standard: 0, snugger: -2 };
