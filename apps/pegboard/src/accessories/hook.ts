// The Hook: five shapes, how far it reaches, and how it hangs.
import { DEFAULT_HOOK, HOOK_REACH, HOOK_SHAPES, READY_HOOKS, coerceHook, type HookSettings } from '../state';
import { HOOK_COUNT, type HookSpec } from '../geometry/hook';
import { hookPicture } from '../pictures';
import { MARK_SEED, controlsFor, defineAccessory, mm, rgb, sizeWords } from './common';

export const hook = defineAccessory<HookSettings>({
  id: 'hook', name: 'Hook', word: 'hook', group: 'Basics', file: 'pegboard-hook.3mf',
  defaults: DEFAULT_HOOK,
  coerce: coerceHook,
  spec: (h, shared, board = true): HookSpec => ({
    kind: 'hook', shape: h.shape, reach: h.reach, hang: h.hang, ...(h.hangCount ? { hangCount: h.hangCount } : {}),
    fit: shared.fit, boardThickness: shared.boardThickness, color: rgb(shared.bodyColor), seed: MARK_SEED, board,
  }),
  controls(host) {
    const c = controlsFor(host);
    return {
      shape: c.tiles('shape', { ariaLabel: 'Hook shape', options: HOOK_SHAPES.map((s) => ({ value: s.value, label: s.label, image: hookPicture(s.value) })) }),
      reach: c.slider('reach', { label: 'Reach', min: HOOK_REACH.min, max: HOOK_REACH.max, step: 1, unit: 'mm', help: 'How far it stands out from the board.' }),
    };
  },
  rail: { shape: ['shape'], size: ['reach'] },
  ready: READY_HOOKS,
  readyHeading: 'Ready-made hooks',
  // The plate is built to the count, so the count has its own range, and there is nothing to pick.
  hangOptions: () => HOOK_COUNT,
  pickable: () => false,
  headline: (b) => `Reach ${mm(b.s.reach)} mm`,
  arrows(b, scene) {
    const r = b.result.report;
    return {
      min: [-r.size[0] / 2, -b.s.reach, 0],
      max: [r.size[0] / 2, 0, r.size[2]],
      labels: { y: `Reach ${sizeWords(b.s.reach)}` },
      // Lying on its side on the plate, the arrow lies with it.
      ...(scene === 'plate' && r.flatMatrix ? { matrix: r.flatMatrix } : {}),
    };
  },
  sizes: { y: { key: 'reach', name: 'Reach' } },
  // Flat in the plane its load is in: seen from the side, so its shape reads.
  look: [-0.85, -0.53, 0.33],
});
