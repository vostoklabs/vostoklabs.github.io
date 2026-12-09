import type { LidItemKind, PlaqueMode } from './lid-items';

/*
  The pictures on the finish and plaque choices of a lid element: a corner of the lid in its own
  color with a shape representing the active item kind (Abc for text, star for icon, Vostok V logo
  for SVG, simple landscape picture for image), drawn the way that choice prints.
*/

/** How an element sits in the lid: laid in flush, cut into it, or laid in with a band round it. */
export type ItemLook = 'inlay' | 'carved' | 'outlined';

const W = 60;
const H = 50;

/** A five-pointed star round (cx, cy), `r` to its points. */
function star(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 === 0 ? r : r * 0.45;
    pts.push(`${(cx + d * Math.cos(a)).toFixed(2)},${(cy + d * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(' ');
}

/** The Vostok Labs V mark paths in its native 568.55 x 524.22 coordinate space. */
const VOSTOK_PATHS =
  '<path d="M385.471,8.276 h171.043 l-194.874,507.665 h-165.99 l82.995,-229.373 z"/>' +
  '<path d="M255.292,225.733 l-82.995,229.373 l-23.352,-60.835 l82.995,-229.373 z"/>' +
  '<path d="M208.588,104.064 l-82.995,229.373 l-23.352,-60.835 l82.995,-229.373 z"/>' +
  '<path d="M152.519,8.276 l-73.63,203.492 l-23.352,-60.835 l51.618,-142.657 z"/>' +
  '<path d="M61.79,8.276 l-29.606,81.823 l-23.352,-60.835 l7.594,-20.988 z"/>';

const toUri = (body: string) =>
  `data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${body}</svg>`)}`;

/** `hex` made darker (amount < 0) or lighter (amount > 0), 0..1. */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', '').padEnd(6, '0').slice(0, 6), 16);
  const ch = (v: number) => Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount);
  const [r, g, b] = [ch((n >> 16) & 255), ch((n >> 8) & 255), ch(n & 255)];
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const ground = (lid: string) => `<rect width="${W}" height="${H}" fill="${lid}"/>`;

/** Render one representative glyph for `kind`, centered at (cx, cy), scaled for finish (large) or plaque (small). */
function glyph(
  kind: LidItemKind,
  size: 'finish' | 'plaque',
  fill: string,
  cutout: string,
  dx = 0,
  dy = 0,
  stroke?: { color: string; width: number },
): string {
  const cx = W / 2 + dx;
  const cy = H / 2 + dy;

  if (kind === 'text') {
    const fs = size === 'finish' ? 21 : 13.5;
    const ty = cy + fs * 0.36;
    const st = stroke
      ? ` stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linejoin="round" paint-order="stroke"`
      : '';
    return `<text x="${cx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="${fs}" letter-spacing="-0.5" fill="${fill}"${st}>Abc</text>`;
  }

  if (kind === 'svg') {
    const s = size === 'finish' ? 0.056 : 0.036;
    const tf = `translate(${cx.toFixed(2)},${cy.toFixed(2)}) scale(${s}) translate(-284.28,-262.11)`;
    const ring = stroke
      ? `<g transform="${tf}" fill="none" stroke="${stroke.color}" stroke-width="${(stroke.width / s).toFixed(1)}" stroke-linejoin="round">${VOSTOK_PATHS}</g>`
      : '';
    return `${ring}<g transform="${tf}" fill="${fill}">${VOSTOK_PATHS}</g>`;
  }

  if (kind === 'image') {
    // Simple landscape picture: rounded frame with mountain peaks and a sun inside.
    const fw = size === 'finish' ? 32 : 21;
    const fh = size === 'finish' ? 24 : 16;
    const rx = size === 'finish' ? 3.2 : 2.2;
    const x0 = cx - fw / 2;
    const y0 = cy - fh / 2;
    const frameOutline = stroke
      ? `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${fw}" height="${fh}" rx="${rx}" fill="none" stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linejoin="round"/>`
      : '';
    const sunX = x0 + fw * 0.72;
    const sunY = y0 + fh * 0.30;
    const sunR = size === 'finish' ? 2.6 : 1.7;
    const mtn =
      `M${(x0 + fw * 0.1).toFixed(1)},${(y0 + fh * 0.86).toFixed(1)}` +
      ` L${(x0 + fw * 0.38).toFixed(1)},${(y0 + fh * 0.36).toFixed(1)}` +
      ` L${(x0 + fw * 0.57).toFixed(1)},${(y0 + fh * 0.64).toFixed(1)}` +
      ` L${(x0 + fw * 0.72).toFixed(1)},${(y0 + fh * 0.48).toFixed(1)}` +
      ` L${(x0 + fw * 0.9).toFixed(1)},${(y0 + fh * 0.86).toFixed(1)} Z`;
    return (
      frameOutline +
      `<rect x="${x0.toFixed(1)}" y="${y0.toFixed(1)}" width="${fw}" height="${fh}" rx="${rx}" fill="${fill}"/>` +
      `<circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="${sunR}" fill="${cutout}"/>` +
      `<path d="${mtn}" fill="${cutout}"/>`
    );
  }

  // Default: 'symbol' -> five-pointed star
  const r = size === 'finish' ? 17 : 11;
  const s = star(cx, cy + (size === 'finish' ? 1.5 : 1), r);
  const ring = stroke
    ? `<polygon points="${s}" fill="none" stroke="${stroke.color}" stroke-width="${stroke.width}" stroke-linejoin="round"/>`
    : '';
  return `${ring}<polygon points="${s}" fill="${fill}"/>`;
}

/** The picture of one finish, with the lid and the element in their colors. */
export function lookPicture(
  look: ItemLook,
  lid: string,
  color: string,
  band: string,
  kind: LidItemKind = 'symbol',
): string {
  if (look === 'carved') {
    // A pocket: its far wall in shadow, its floor a shade under the lid.
    const wall = shade(lid, -0.45);
    const floor = shade(lid, -0.2);
    return toUri(
      `${ground(lid)}${glyph(kind, 'finish', wall, lid, 0, 0)}${glyph(kind, 'finish', floor, lid, 1.3, 1.3)}`,
    );
  }
  const stroke = look === 'outlined' ? { color: band, width: kind === 'text' ? 5 : 6.5 } : undefined;
  return toUri(`${ground(lid)}${glyph(kind, 'finish', color, lid, 0, 0, stroke)}`);
}

/** The picture of one plaque choice: dots of a pattern on the lid, and the plate that keeps them off. */
export function plaquePicture(
  mode: PlaqueMode,
  lid: string,
  color: string,
  plaque: string,
  dots: string,
  kind: LidItemKind = 'symbol',
): string {
  let pattern = '';
  for (let y = 5; y < H; y += 8) for (let x = 5 + ((y / 8) % 2) * 4; x < W; x += 8) pattern += `<circle cx="${x}" cy="${y}" r="1.6" fill="${dots}"/>`;
  const plate = { x: 11, y: 9, w: W - 22, h: H - 18 };
  const bg = mode === 'color' ? plaque : lid;
  const clear = mode === 'none' ? '' : `<rect x="${plate.x}" y="${plate.y}" width="${plate.w}" height="${plate.h}" rx="4" fill="${bg}"/>`;
  const edge = mode === 'plain' ? `<rect x="${plate.x}" y="${plate.y}" width="${plate.w}" height="${plate.h}" rx="4" fill="none" stroke="${shade(lid, -0.25)}" stroke-dasharray="2 2"/>` : '';
  return toUri(`${ground(lid)}${pattern}${clear}${edge}${glyph(kind, 'plaque', color, bg, 0, 0)}`);
}
