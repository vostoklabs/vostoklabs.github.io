// How a gift is pictured when it does not say: the page behind it, warm and quiet and never the
// gift's own colour, and where the camera stands.
export const GROUND = { classic: '#f3dedd', blush: '#f7efe9', snow: '#efcfd0', night: '#f0dfe4', lilac: '#efe9f5', sky: '#e6eef5', ink: '#ead9d2', caution: '#efe6d3' };
export const LOOK = [-0.25, -1.1, 1.75];
/** From the corner, for a gift much longer than it is deep: it runs across the square card. */
const LONG = [-0.86, -0.86, 1.9];
/** Where a gift is pictured from when it does not say, from the size of what was built. */
export function lookOf(built) {
  const span = (i) => Math.max(...built.pieces.map((p) => p.max[i])) - Math.min(...built.pieces.map((p) => p.min[i]));
  return built.pieces.length < 6 && span(0) > 2 * span(1) ? LONG : LOOK;
}
/** The view a card shows: the gift's own first one, or a keychain with its key ring. */
export const cardViewOf = (g, built) => g.cardView ?? g.views?.[0]?.id ?? (built.props.some((p) => p.views?.includes('card')) ? 'card' : 'shown');
/** What a picture was taken from: the values, and the sizes of what they built to 0.1 mm. */
export function cardKey(values, built) {
  const text = JSON.stringify([Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)), built.pieces.map((p) => [p.id, ...p.max.map((m, i) => (m - p.min[i]).toFixed(1))])]);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}
