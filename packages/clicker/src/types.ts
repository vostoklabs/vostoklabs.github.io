// What the parts of a clicker share.

/** A closed 2D ring (list of [x,y]); EvenOdd fill handles outer/hole nesting. */
export type Ring = [number, number][];

/** Letter blocks: walls between the keys, or none. */
export type BlockStyle = 'walls' | 'open';
/** What the outside of the body looks like. */
export type BlockTexture = 'smooth' | 'knurl' | 'ribs' | 'flutes' | 'dots' | 'chevron' | 'hearts' | 'polka';
/** Letter blocks: the keycap on every key, one of the Keycap generator's three MX 1u caps. */
export type BlockKeycap = 'standard' | 'low' | 'thocky';

export interface KeycapAsset {
  shell: { positions: number[]; indices: number[] };
  stem?: { positions: number[]; indices: number[] } | null;
  meta: {
    topZ: number;
    dishBottomZ: number;
    center: [number, number];
    topExtent?: [number, number];
    bbox: { min: number[]; max: number[] };
    /* The stem, as the shelf's Keycap trim reads it: its height is the socket the switch's
       cross goes into, unless `socketDepthMM` says otherwise. */
    hasStem?: boolean;
    stemBbox?: { min: number[]; max: number[] };
    socketDepthMM?: number;
  };
}

/** The keycaps a build can pick from, by profile. A single cap is the Standard one. */
export type KeycapSet = Partial<Record<BlockKeycap, KeycapAsset>>;
