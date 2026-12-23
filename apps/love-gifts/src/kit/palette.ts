// Colour pairs a gift opens in, and the ones offered on it.
export interface Pair {
  id: string;
  label: string;
  a: string;
  b: string;
  /** For the one part a customer can add: a border. */
  c: string;
}
export const PAIRS = {
  classic: { id: 'classic', label: 'Red', a: '#c8102e', b: '#f7f7f5', c: '#f2a9b8' },
  blush: { id: 'blush', label: 'Blush', a: '#f2c4c9', b: '#c8102e', c: '#f7f7f5' },
  snow: { id: 'snow', label: 'Snow', a: '#f7f7f5', b: '#c8102e', c: '#f2a9b8' },
  night: { id: 'night', label: 'Night', a: '#161616', b: '#e6398b', c: '#f7f7f5' },
  lilac: { id: 'lilac', label: 'Lilac', a: '#c6b5e3', b: '#8e44ad', c: '#f7f7f5' },
  sky: { id: 'sky', label: 'Sky', a: '#a8d0ec', b: '#0a5cd5', c: '#f7f7f5' },
  ink: { id: 'ink', label: 'Ink', a: '#f7f7f5', b: '#161616', c: '#c8102e' },
  black: { id: 'black', label: 'Black', a: '#161616', b: '#f7f7f5', c: '#c8102e' },
  caution: { id: 'caution', label: 'Caution', a: '#f5c518', b: '#161616', c: '#f7f7f5' },
} satisfies Record<string, Pair>;
export type PairId = keyof typeof PAIRS;
