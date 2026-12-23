// The build on the screen as the parts of its 3MF: each piece an object of its own, each body in
// its colour, laid on as many plates as it takes.
import type { ExportPart } from '@vostok/export';
import type { Built } from './engine';
import type { Laid } from './plate';
import { rgb } from './scene';

export function fileParts(b: Built, laid: Laid, colours: (slot: string, piece: number) => string): ExportPart<Float64Array>[] {
  let i = 0;
  return b.sets.flatMap((set) =>
    set.pieces.flatMap((p) => {
      const n = i++;
      const at = laid.at[n]!;
      return p.bodies.map((body) => {
        const positions = Float64Array.from(body.positions);
        for (let k = 0; k < positions.length; k += 3) {
          positions[k]! += at.x;
          positions[k + 1]! += at.y;
        }
        return {
          name: p.bodies.length > 1 ? `${p.name} · ${body.name}` : p.name,
          positions,
          indices: body.indices,
          color: rgb(colours(body.slot, n)),
          group: `${n}`,
          ...(laid.plates > 1 ? { plate: at.plate + 1 } : {}),
        };
      });
    }),
  );
}
