// What each kind opens as, and what follows a change of kind or design: one place, so the screen
// (main.ts `chooseKind` / `followDesign`) and the tile pictures (scripts/pictures, scripts/templates)
// cannot disagree about it. No DOM: the node tests run it too.
import { DEFAULT_SETTINGS, defaultFontOf, type OrnamentKind, type OrnamentSettings } from './state';
import type { FlatHanger } from './geometry/flatTypes';
import { portedDesignOf } from './ported/prepare';
import { followSamples } from './ported-ui';
import { isSample } from './templates';

/** The holder a design comes with: the names tree's star and the snowflake tag carry a hole, as
 *  in Laser Studio (3 mm and 4.5 mm); everything else a loop. */
export function holderOfDesign(s: OrnamentSettings): { hanger: FlatHanger; eye: number } {
  const d = portedDesignOf(s);
  if (d === 'names-tree') return { hanger: 'hole', eye: 3 };
  if (d === 'snowflake-tag') return { hanger: 'hole', eye: 4.5 };
  return { hanger: DEFAULT_SETTINGS.flatHanger, eye: DEFAULT_SETTINGS.holeSize };
}

/**
 * After a change of kind or design (another kind, the tree's style, another flat outline), the
 * settings that follow it, in place: the words nobody typed become the new design's samples, and
 * the holder follows the design's own while the customer has not picked one. The Family ring's
 * names run right round its rim, so it never hangs by a hole through it.
 */
export function followDesignState(s: OrnamentSettings, was: OrnamentSettings): void {
  followSamples(s, isSample);
  const holderWas = holderOfDesign(was);
  const holderNow = holderOfDesign(s);
  if (s.flatHanger === holderWas.hanger && s.holeSize === holderWas.eye) {
    s.flatHanger = holderNow.hanger;
    s.holeSize = holderNow.eye;
  }
  if (s.kind === 'ring' && s.flatHanger === 'hole') s.flatHanger = 'loop';
}

/** Another kind, in place: its face follows while the customer has not picked one
 *  (`defaultFontOf`), then everything `followDesignState` follows. Returns the settings before. */
export function chooseKindState(s: OrnamentSettings, k: OrnamentKind): OrnamentSettings {
  const was = { ...s };
  s.kind = k;
  if (s.font === defaultFontOf(was)) s.font = defaultFontOf(s);
  followDesignState(s, was);
  return was;
}

/** The settings a kind opens with, picked from the first screen: what its Kind tile shows. */
export function kindOpening(k: OrnamentKind): OrnamentSettings {
  const s = JSON.parse(JSON.stringify(DEFAULT_SETTINGS)) as OrnamentSettings;
  if (k !== s.kind) chooseKindState(s, k);
  return s;
}
