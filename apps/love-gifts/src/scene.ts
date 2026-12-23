// A build as the parts the stage draws, in one of the gift's views.
import type { ViewerPart } from '@vostok/viewer';
import type { Built } from './engine';
import type { Gift } from './gift';
import type { Laid } from './plate';
import { WITH_RING } from './kit/props';
import type { Surface } from './kit/surface';

type RGB = [number, number, number];
export const rgb = (hex: string): RGB => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as RGB;

/** The surface moved by a row-major 3x4 matrix. */
function moved(s: Surface, m: number[]): Surface {
  const positions = new Float32Array(s.positions.length);
  const normals = new Float32Array(s.normals.length);
  for (let i = 0; i < positions.length; i += 3) {
    const [x, y, z] = [s.positions[i]!, s.positions[i + 1]!, s.positions[i + 2]!];
    const [u, v, w] = [s.normals[i]!, s.normals[i + 1]!, s.normals[i + 2]!];
    for (let r = 0; r < 3; r++) {
      const [a, b, c, d] = [m[r * 4]!, m[r * 4 + 1]!, m[r * 4 + 2]!, m[r * 4 + 3]!];
      positions[i + r] = a * x + b * y + c * z + d;
      normals[i + r] = a * u + b * v + c * w;
    }
  }
  return { positions, normals, indices: s.indices };
}

/** The view every gift has: what the file holds, on its build plates. */
export const ON_PLATE = 'plate';

export interface View {
  id: string;
  label: string;
}
/** The views a build can be seen in, the first being how it opens: the gift's own, each only while
 *  something moves or appears in it (no Closed without the box), the plate, its back when there are
 *  words on it, and with its key ring when it has one. Many of one gift are only seen as they print. */
export function viewsOf(g: Gift, b: Built, laid: Laid): View[] {
  const plate = { id: ON_PLATE, label: laid.plates > 1 ? 'Print plates' : 'Print plate' };
  if (b.sets.length > 1) return [plate];
  const shows = (id: string) => b.sets.some((s) => s.props.some((p) => p.views?.includes(id)) || s.pieces.some((p) => p.show?.[id] || p.bodies.some((x) => x.show?.[id])));
  const own = (g.views ?? []).filter((v) => shows(v.id));
  const ring = b.sets.some((s) => s.props.some((p) => p.views?.includes(WITH_RING))) && !own.some((v) => v.id === WITH_RING);
  const back = b.sets.some((s) => s.pieces.some((p) => p.show?.back)) && !own.some((v) => v.id === 'back');
  return [...own, plate, ...(back ? [{ id: 'back', label: 'Back' }] : []), ...(ring ? [{ id: WITH_RING, label: 'With key ring' }] : [])];
}

/** Where each plate stands, side by side in rows, their middle at 0. */
export function plateSpots(plates: number, [w, d]: [number, number]): [number, number][] {
  const cols = Math.ceil(Math.sqrt(plates));
  const rows = Math.ceil(plates / cols);
  return Array.from({ length: plates }, (_, i) => [((i % cols) - (cols - 1) / 2) * (w + 20), ((rows - 1) / 2 - Math.floor(i / cols)) * (d + 20)]);
}

export function sceneOf(b: Built, laid: Laid, colours: (slot: string, piece: number) => string, view: string, spots: [number, number][]): ViewerPart[] {
  const parts: ViewerPart[] = [];
  let n = 0;
  let piece = 0;
  for (const set of b.sets) {
    for (const p of set.pieces) {
      for (const body of p.bodies) {
        let s = b.surfaces[n++]!;
        if (view === ON_PLATE) {
          const at = laid.at[piece]!;
          const [x, y] = spots[at.plate]!;
          s = moved(s, [1, 0, 0, at.x + x, 0, 1, 0, at.y + y, 0, 0, 1, 0]);
        } else {
          const m = body.show?.[view] ?? p.show?.[view];
          if (m) s = moved(s, m);
        }
        parts.push({ name: `${p.name} ${body.name}`, ...s, color: rgb(colours(body.slot, piece)) });
      }
      piece++;
    }
  }
  let k = 0;
  for (const set of b.sets) {
    for (const p of set.props) {
      const s = b.props[k++]!;
      if (view === ON_PLATE || (p.views && !p.views.includes(view))) continue;
      parts.push({ name: 'prop', ...s, color: rgb(p.colour), ...(p.finish ? { finish: p.finish } : {}) });
    }
  }
  return parts;
}
