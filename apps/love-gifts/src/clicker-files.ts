// The files a clicker is built from, fetched once and only for the gifts that ask for them: the
// switch's pocket, the post and the switch itself, and a keycap when one is picked.
import { readModel } from '@vostok/export/read';
import { loadClickerParts, toKeycapAsset } from '@vostok/clicker/load';
import type { BlockKeycap } from '@vostok/clicker/types';
import socketUrl from '@vostok/clicker/assets/mx-socket.3mf?url';
import stemUrl from '@vostok/clicker/assets/mx-stem.3mf?url';
import switchUrl from '@vostok/clicker/assets/mx-switch.3mf?url';
import lowUrl from '@vostok/clicker/assets/low.json?url';
import standardUrl from '@vostok/clicker/assets/standard.json?url';
import thockyUrl from '@vostok/clicker/assets/thocky.json?url';
import type { ClickerKit } from './kit/kit';

const CAPS: Record<BlockKeycap, string> = { low: lowUrl, standard: standardUrl, thocky: thockyUrl };

async function file(url: string): Promise<Uint8Array> {
  const r = await fetch(url);
  if (!r.ok) throw new Error('A part of the clicker did not load. Check your connection.');
  return new Uint8Array(await r.arrayBuffer());
}
let parts: ClickerKit | null = null;

/** The parts, and those of `caps` that are a keycap's name. What did not come is asked for again by
 *  the next build. */
export async function clickerFiles(wasm: unknown, caps: string[]): Promise<ClickerKit> {
  if (!parts) {
    const [socket, stem, sw] = await Promise.all([socketUrl, stemUrl, switchUrl].map(async (url) => readModel(await file(url), 'part.3mf')));
    parts ??= { ...loadClickerParts(wasm, { socket: socket!, stem: stem!, switch: sw! }), caps: {} };
  }
  for (const [id, url] of Object.entries(CAPS) as [BlockKeycap, string][]) {
    if (!caps.includes(id) || parts.caps[id]) continue;
    parts.caps[id] = toKeycapAsset(JSON.parse(new TextDecoder().decode(await file(url))))!;
  }
  return parts;
}
