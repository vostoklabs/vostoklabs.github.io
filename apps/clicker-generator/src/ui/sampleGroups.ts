/*
  The Image panel's sample groups: one kit sample grid per pack, then the stock samples. A pack
  with ready-made clickers has them in a grid of their own, ahead of its pictures: a picture opens
  the import window, a ready-made clicker is finished the moment it loads.

  Every group folds under its heading, so a long pack list does not push the stock samples out of
  sight. A pack starts open in its season and folded out of it; the stock samples always start
  open. The rule decides on each visit (nothing is saved), and the kit opens the group holding a
  design the moment it becomes the loaded one (`setSelected`), so it is never hidden.
*/
import { sampleGrid, type SampleGridHandle } from '@vostok/ui-kit';
import type { RgbaImage } from '@vostok/trace';
import { SAMPLES } from '../image/sample';
import { clickerUrl, designUrl, inSeason, loadDesignImage, orderedDesignPacks, packFold, type PackClicker } from '../packs';

/** The groups in the order they show, each ready to append. `onSample` is the panel's own
 *  callback: what to load, and the name the loaded tile is known by. `onClicker` opens a pack's
 *  ready-made clicker. */
export function sampleGroups(
  onSample: (load: () => Promise<RgbaImage>, label: string) => void,
  onClicker: (clicker: PackClicker) => void,
  now: Date = new Date(),
): SampleGridHandle[] {
  const grids: SampleGridHandle[] = [];
  /* Packs FIRST, samples after. The packs are the artwork people come for and the bundled
     samples are a demo; with the samples on top, the pack sat below the fold of a 768px
     screen and had to be scrolled to. */
  for (const pack of orderedDesignPacks(now)) {
    // The chip is ordering made visible, never a gate — `inSeason` never hides a pack, so
    // the heading has to explain why Halloween is at the top in October and lower in June.
    const season = inSeason(pack, now) ? ' · in season' : '';
    const clickers = pack.clickers ?? [];
    if (clickers.length) {
      grids.push(sampleGrid({
        heading: `${pack.name}, ready-made${season}`,
        fold: packFold(pack, now),
        bare: true,
        items: clickers.map((c) => ({ id: c.name, src: clickerUrl(pack, c), label: c.name })),
        onPick: (_item, index) => {
          const clicker = clickers[index];
          if (clicker) onClicker(clicker);
        },
      }));
    }
    if (!pack.designs.length) continue;
    grids.push(sampleGrid({
      heading: `${pack.name}${clickers.length ? ', pictures' : ''}${season}`,
      fold: packFold(pack, now),
      // Keyed by NAME rather than a `packId:designId` pair: `onSample`'s only channel back
      // from `mount.ts` is the label it built the status line from (`design.name` /
      // `s.name`, below), not an id, so the name is the one string both sides actually share.
      items: pack.designs.map((d) => ({ id: d.name, src: designUrl(pack, d), label: d.name })),
      onPick: (_item, index) => {
        // By index into the same array `items` was built from, rather than re-finding the
        // design by id — the two are already in lockstep (`items` is a 1:1 map of
        // `pack.designs`).
        const design = pack.designs[index];
        // Straight down the sample path: one decode, the same colour wizard, the same
        // quantiser and the same palette an uploaded PNG gets. A pack that imported its
        // artwork its own way would be a second pipeline to keep in step with the first.
        if (design) onSample(() => loadDesignImage(pack, design), design.name);
      },
    }));
  }
  grids.push(sampleGrid({
    heading: 'Choose a sample image',
    fold: 'open',
    items: SAMPLES.map((s) => ({ id: s.name, src: s.src, label: s.name })),
    onPick: (_item, idx) => onSample(SAMPLES[idx].load, SAMPLES[idx].name),
  }));
  return grids;
}
