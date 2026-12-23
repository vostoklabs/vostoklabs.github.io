import {
  button,
  buttonRow,
  dialog,
  effectiveMotion,
  el,
  segmentedControl,
  sliderRow,
  toggleSwitch,
  type LengthUnits,
} from '@vostok/ui-kit';
import { BOX_STYLES, styleMeta, type BoxStyleMeta } from './geometry/spec';
import type { BoxStyleId, DimMode } from './geometry/types';

export const ONBOARDING_STORAGE_KEY = 'box-generator-onboarding-dismissed';

/** Two-tone neutral palette used for guided creation so body, lid, and latch read clearly. */
export const GUIDED_PALETTE = {
  body: '#3b4454',
  lid: '#e2e6ec',
  latch: '#f08c3a',
  pattern: '#64748b',
  text: '#161616',
  symbol: '#f08c3a',
} as const;

export type GuidedLidChoice = 'plain' | 'decorated';

export interface GuidedResult {
  style: BoxStyleId;
  dimMode: DimMode;
  length: number;
  width: number;
  height: number;
  baseHeight: number;
  lidHeight: number;
  lidChoice: GuidedLidChoice;
}

export interface TourStep {
  title: string;
  body: string;
  target: () => HTMLElement | null;
  onEnter?: () => void;
}

export interface OnboardingHost {
  getUnits(): LengthUnits;
  /** Apply the guided wizard's final selections to the app. */
  applyGuided(result: GuidedResult): void;
  /** Return the 4 highlight targets for the existing-templates tour. */
  getTourSteps(): TourStep[];
  /** Return the mini-tutorial steps shown after picking a decorated lid. */
  getLidTutorialSteps(): TourStep[];
}

const SPRITE_COLS = 6;
const SPRITE_OPEN = 12;

/**
 * A box's two pictures, made by scripts/render-box-onboarding.mjs. `spin` is its slow turn: one
 * animated picture the browser plays itself, a frame every 2 degrees, so it is as smooth with
 * ten on screen as with one. `open` is a sheet this page steps through: the closed box as the
 * turn starts, then the frames that open it.
 */
function previewUrl(style: BoxStyleId, kind: 'spin' | 'open'): string {
  const base = import.meta.env.BASE_URL || '/';
  return `${base.endsWith('/') ? base : `${base}/`}onboarding/${style}-${kind}.webp`;
}

export function isOnboardingDismissed(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setOnboardingDismissed(dismissed: boolean): void {
  try {
    if (dismissed) localStorage.setItem(ONBOARDING_STORAGE_KEY, '1');
    else localStorage.removeItem(ONBOARDING_STORAGE_KEY);
  } catch {
    /* ignore storage errors in restricted/embedded contexts */
  }
}

interface StockPreset {
  id: string;
  name: string;
  note: string;
  l: number;
  w: number;
  h: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function stockPresetsFor(m: BoxStyleMeta): StockPreset[] {
  const lim = m.limits;
  const d = m.defaults;
  const fit = (id: string, name: string, note: string, l: number, w: number, h: number): StockPreset => ({
    id,
    name,
    note,
    l: Math.round(clamp(l, lim.minInnerL, lim.maxInnerL)),
    w: Math.round(clamp(w, lim.minInnerW, lim.maxInnerW)),
    h: Math.round(clamp(h, lim.minInnerH, lim.maxInnerH)),
  });
  return [
    fit('small', 'Small / Pocket', 'SD cards, earbuds, tiny parts', 54, 38, 16),
    fit('default', 'Standard', 'Balanced everyday size', d.innerL, d.innerW, d.innerH),
    fit('large', 'Large / Desk', 'Tools, cables, dice sets', 120, 76, 34),
    fit('xl', 'XL / Organizer', 'Bigger storage & multi-bay trays', 165, 100, 46),
  ];
}

function makeCard(
  className: string,
  children: (HTMLElement | string)[],
  onClick: () => void,
): HTMLElement {
  const card = el(
    'div',
    {
      className,
      attrs: { role: 'button', tabindex: '0' },
    },
    children,
  );
  card.addEventListener('click', onClick);
  card.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onClick();
    }
  });
  return card;
}

/** Visible bounding rect of `node`, clipped to any scrollable/hidden ancestors so the spotlight
 *  ring never spills outside a sidebar or past a footer. */
function visibleRectOf(node: HTMLElement): { left: number; top: number; right: number; bottom: number } {
  let { left, top, right, bottom } = node.getBoundingClientRect();
  let parent = node.parentElement;
  while (parent && parent !== document.body) {
    const style = getComputedStyle(parent);
    if (/(hidden|auto|scroll|clip)/.test(`${style.overflowX} ${style.overflowY}`)) {
      const pr = parent.getBoundingClientRect();
      left = Math.max(left, pr.left);
      top = Math.max(top, pr.top);
      right = Math.min(right, pr.right);
      bottom = Math.min(bottom, pr.bottom);
    }
    parent = parent.parentElement;
  }
  return {
    left: Math.max(4, left),
    top: Math.max(4, top),
    right: Math.min(window.innerWidth - 4, Math.max(left + 16, right)),
    bottom: Math.min(window.innerHeight - 4, Math.max(top + 16, bottom)),
  };
}

/** Run a spotlight tour over the live workspace with a dimmed backdrop cutout and floating callout. */
export function startSimpleTour(steps: TourStep[], label = 'Quick tour'): () => void {
  if (steps.length === 0) return () => {};
  let index = 0;

  const ring = el('div', { className: 'bg-tour-ring', attrs: { 'aria-hidden': 'true' } });
  const backdrop = el('div', { className: 'bg-tour-backdrop', attrs: { 'aria-hidden': 'true' } }, [ring]);

  const badge = el('span', { className: 'bg-tour__step' });
  const heading = el('h3', { className: 'bg-tour__title' });
  const copy = el('p', { className: 'bg-tour__body' });

  const skipBtn = button({
    label: 'Skip',
    emphasis: 'secondary',
    onClick: () => cleanup(),
  });
  const backBtn = button({
    label: 'Back',
    emphasis: 'secondary',
    onClick: () => {
      if (index > 0) showStep(index - 1);
    },
  });
  const nextBtn = button({
    label: 'Next',
    emphasis: 'primary',
    onClick: () => {
      if (index + 1 < steps.length) showStep(index + 1);
      else cleanup();
    },
  });

  const actions = el('div', { className: 'bg-tour__actions' }, [
    skipBtn,
    buttonRow(backBtn, nextBtn),
  ]);
  const card = el('div', { className: 'bg-tour', attrs: { role: 'dialog', 'aria-label': label } }, [
    badge,
    heading,
    copy,
    actions,
  ]);
  document.body.append(backdrop, card);

  const position = (target: HTMLElement | null) => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cw = Math.min(328, vw - 24);
    const ch = card.offsetHeight || 172;

    if (!target) {
      ring.hidden = true;
      card.style.left = `${Math.round((vw - cw) / 2)}px`;
      card.style.top = `${Math.round((vh - ch) / 2)}px`;
      return;
    }

    ring.hidden = false;
    const pad = 4;
    const r = visibleRectOf(target);
    const rx = Math.max(4, r.left - pad);
    const ry = Math.max(4, r.top - pad);
    const rw = Math.min(vw - 8 - rx, r.right - r.left + pad * 2);
    const rh = Math.min(vh - 8 - ry, r.bottom - r.top + pad * 2);

    ring.style.left = `${Math.round(rx)}px`;
    ring.style.top = `${Math.round(ry)}px`;
    ring.style.width = `${Math.round(rw)}px`;
    ring.style.height = `${Math.round(rh)}px`;

    // Place the callout card clear of the highlighted region.
    let left = rx + rw + 18;
    let top = ry;
    if (left + cw > vw - 12) {
      // Try left of the target
      if (rx - cw - 18 >= 12) {
        left = rx - cw - 18;
      } else {
        // Place below or above the target
        left = Math.max(12, Math.min(vw - cw - 12, rx + rw / 2 - cw / 2));
        top = ry + rh + 18 <= vh - ch - 12 ? ry + rh + 18 : Math.max(12, ry - ch - 18);
      }
    }
    if (top + ch > vh - 12) top = Math.max(12, vh - ch - 12);
    if (top < 12) top = 12;

    card.style.left = `${Math.round(left)}px`;
    card.style.top = `${Math.round(top)}px`;
  };

  const showStep = (next: number) => {
    index = next;
    const step = steps[index]!;
    step.onEnter?.();
    badge.textContent = `${label} · ${index + 1} of ${steps.length}`;
    heading.textContent = step.title;
    copy.textContent = step.body;
    backBtn.hidden = index === 0;
    nextBtn.setLabel(index + 1 === steps.length ? 'Done' : 'Next');
    requestAnimationFrame(() => position(step.target()));
  };

  const onResize = () => position(steps[index]?.target() ?? null);
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') cleanup();
  };
  window.addEventListener('resize', onResize);
  window.addEventListener('keydown', onKey);

  function cleanup() {
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKey);
    backdrop.remove();
    card.remove();
  }

  showStep(0);
  return cleanup;
}

/** Preload the box pictures once per session so Step 1 opens instantaneously. */
let spritesPreloaded = false;
function preloadSprites(): void {
  if (spritesPreloaded) return;
  spritesPreloaded = true;
  for (const s of BOX_STYLES) {
    for (const kind of ['open', 'spin'] as const) {
      const img = new Image();
      img.src = previewUrl(s.id, kind);
    }
  }
}

/** Open the welcome & guided onboarding flow. */
export function openOnboarding(host: OnboardingHost): void {
  preloadSprites();
  let dontShowAgain = isOnboardingDismissed();
  let mode: 'welcome' | 'guided' = 'welcome';
  let step = 0; // 0 = box type, 1 = size, 2 = lid

  // Guided state
  let chosenStyle: BoxStyleId = 'pip-rugged';
  let sizeMode: 'stock' | 'exact' = 'stock';
  let chosenPresetId = 'default';
  let dimMode: DimMode = 'inside';
  const initMeta = styleMeta(chosenStyle);
  let customL = initMeta.defaults.innerL;
  let customW = initMeta.defaults.innerW;
  let customH = initMeta.defaults.innerH;
  let lidChoice: GuidedLidChoice = 'plain';

  let animRaf = 0;
  let disposed = false;

  const stopCardTimers = () => {
    if (animRaf) cancelAnimationFrame(animRaf);
    animRaf = 0;
  };

  const body = el('div', { className: 'bg-onboard' });
  const dontShowToggle = toggleSwitch({
    label: "Don't show this again",
    checked: dontShowAgain,
    onChange: (on) => {
      dontShowAgain = on;
      setOnboardingDismissed(on);
    },
  });

  const backBtn = button({
    label: 'Back',
    emphasis: 'secondary',
    onClick: () => {
      if (mode === 'guided' && step > 0) {
        step--;
        render();
      } else if (mode === 'guided') {
        mode = 'welcome';
        render();
      }
    },
  });

  const nextBtn = button({
    label: 'Next',
    emphasis: 'primary',
    onClick: () => {
      const m = styleMeta(chosenStyle);
      if (step === 0) {
        step = 1;
        render();
      } else if (step === 1) {
        if (!m.decoratable) {
          finishGuided();
        } else {
          step = 2;
          render();
        }
      } else {
        finishGuided();
      }
    },
  });

  const closeWelcomeBtn = button({
    label: 'Close',
    emphasis: 'secondary',
    onClick: () => {
      setOnboardingDismissed(dontShowAgain);
      modal.close();
    },
  });

  const footerLeft = el('div', { className: 'bg-onboard__remember' }, [dontShowToggle]);
  const footerNav = el('div', { className: 'bg-onboard__nav' }, [backBtn, nextBtn]);
  const footerBar = el('div', { className: 'bg-onboard__footer' }, [footerLeft, closeWelcomeBtn, footerNav]);
  const shell = el('div', { className: 'bg-onboard__shell' }, [body, footerBar]);

  const modal = dialog({
    title: 'Welcome to 3D Box Generator',
    content: shell,
    size: 'wide',
    onClose: () => {
      disposed = true;
      stopCardTimers();
    },
  });

  function applyStyleDefaults(id: BoxStyleId) {
    chosenStyle = id;
    const m = styleMeta(id);
    customL = m.defaults.innerL;
    customW = m.defaults.innerW;
    customH = m.defaults.innerH;
    chosenPresetId = 'default';
    if (!m.decoratable) lidChoice = 'plain';
  }

  function splitPipHeight(m: BoxStyleMeta, totalH: number): { baseHeight: number; lidHeight: number } {
    const ratio = m.defaults.baseH / Math.max(1, m.defaults.baseH + m.defaults.lidH);
    const lidHeight = Math.max(6, Math.round(totalH * (1 - ratio)));
    const baseHeight = Math.max(8, Math.round(totalH - lidHeight));
    return { baseHeight, lidHeight };
  }

  function finishGuided() {
    const m = styleMeta(chosenStyle);
    let length = customL;
    let width = customW;
    let height = customH;

    if (sizeMode === 'stock') {
      const preset = stockPresetsFor(m).find((p) => p.id === chosenPresetId) ?? stockPresetsFor(m)[1]!;
      length = preset.l;
      width = preset.w;
      height = preset.h;
    }

    const { baseHeight, lidHeight } = m.isPip
      ? splitPipHeight(m, height)
      : { baseHeight: height, lidHeight: 0 };

    const finalChoice: GuidedLidChoice = m.decoratable ? lidChoice : 'plain';
    setOnboardingDismissed(dontShowAgain);
    modal.close();
    host.applyGuided({
      style: chosenStyle,
      dimMode: sizeMode === 'stock' ? 'inside' : dimMode,
      length,
      width,
      height,
      baseHeight,
      lidHeight,
      lidChoice: finalChoice,
    });
    if (finalChoice === 'decorated') {
      window.setTimeout(() => {
        startSimpleTour(host.getLidTutorialSteps(), 'Lid design guide');
      }, 320);
    }
  }

  function renderWelcome() {
    stopCardTimers();
    closeWelcomeBtn.hidden = false;
    footerNav.hidden = true;
    body.replaceChildren(
      el('p', {
        className: 'bg-onboard__lead',
        text: 'How would you like to start your box?',
      }),
      el('div', { className: 'bg-onboard__choices' }, [
        makeCard(
          'bg-onboard__card bg-onboard__card--primary',
          [
            el('div', { className: 'bg-onboard__card-title', text: 'Create a box with guidance' }),
            el('p', {
              className: 'bg-onboard__card-desc',
              text: 'Pick a box mechanism, choose stock or exact dimensions, and decide between a plain or decorated lid.',
            }),
          ],
          () => {
            mode = 'guided';
            step = 0;
            render();
          },
        ),
        makeCard(
          'bg-onboard__card',
          [
            el('div', { className: 'bg-onboard__card-title', text: 'Start from existing templates' }),
            el('p', {
              className: 'bg-onboard__card-desc',
              text: 'Jump straight into the styled box gallery with a quick 4-step tour of the main controls.',
            }),
          ],
          () => {
            setOnboardingDismissed(dontShowAgain);
            modal.close();
            startSimpleTour(host.getTourSteps(), 'Quick tour');
          },
        ),
      ]),
    );
  }

  function renderStepBoxType() {
    stopCardTimers();
    const grid = el('div', { className: 'bg-onboard__styles' });
    const cardState = new Map<
      BoxStyleId,
      {
        sprite: HTMLElement;
        turn: HTMLImageElement | null;
        rows: number;
        hasLid: boolean;
        hovered: boolean;
        openProgress: number;
        lastFrame: number;
        turning: boolean;
      }
    >();

    const setSpriteFrame = (st: { sprite: HTMLElement; rows: number; lastFrame: number }, frame: number) => {
      if (st.lastFrame === frame) return;
      st.lastFrame = frame;
      const col = frame % SPRITE_COLS;
      const row = Math.floor(frame / SPRITE_COLS);
      const xPct = (col / (SPRITE_COLS - 1)) * 100;
      const yPct = st.rows > 1 ? (row / (st.rows - 1)) * 100 : 0;
      st.sprite.style.backgroundPosition = `${xPct}% ${yPct}%`;
    };

    /** The sheet shows the closed box until the turn has loaded, and the box opening under the
     *  pointer. The rest of the time it is away and the turn under it shows. */
    const paintCard = (id: BoxStyleId) => {
      const st = cardState.get(id);
      if (!st) return;
      const opening = st.openProgress > 0.01 && st.hasLid;
      setSpriteFrame(st, opening ? 1 + Math.min(SPRITE_OPEN - 1, Math.floor(st.openProgress * SPRITE_OPEN)) : 0);
      st.sprite.hidden = st.turning && !opening;
      // The opening box is drawn alone: the turn would show through the clear parts of its sheet.
      if (st.turn) st.turn.hidden = opening;
    };

    const updateSelection = () => {
      for (const node of Array.from(grid.children) as HTMLElement[]) {
        node.classList.toggle('bg-onboard__style--active', node.dataset.style === chosenStyle);
      }
      const m = styleMeta(chosenStyle);
      nextBtn.setLabel('Next: Size');
      summary.textContent = `${m.name} — ${m.blurb} Hover any box to see how it opens.`;
    };

    for (const s of BOX_STYLES) {
      const rows = s.hasLid ? Math.ceil((1 + SPRITE_OPEN) / SPRITE_COLS) : 1;
      const sprite = el('div', { className: 'bg-onboard__sprite' });
      sprite.style.backgroundImage = `url("${previewUrl(s.id, 'open')}")`;
      sprite.style.backgroundSize = `${SPRITE_COLS * 100}% ${rows * 100}%`;
      sprite.style.backgroundPosition = '0% 0%';
      // The turn lies under the sheet until it has loaded. It starts on the sheet's closed box,
      // so taking the sheet away then shows no change. Reduced motion keeps the still box.
      const turn = effectiveMotion() === 'reduced' ? null : el('img', { className: 'bg-onboard__turn', attrs: { alt: '', src: previewUrl(s.id, 'spin') } });
      const st = { sprite, turn, rows, hasLid: s.hasLid, hovered: false, openProgress: 0, lastFrame: 0, turning: false };
      cardState.set(s.id, st);

      const preview = el('div', { className: 'bg-onboard__thumb-wrap', attrs: { role: 'img', 'aria-label': s.name } }, [sprite]);
      if (turn) {
        turn.addEventListener('load', () => {
          st.turning = true;
          paintCard(s.id);
        });
        preview.prepend(turn);
      }
      const card = makeCard(
        'bg-onboard__style',
        [
          preview,
          el('div', { className: 'bg-onboard__style-name', text: s.shortName }),
        ],
        () => {
          applyStyleDefaults(s.id);
          updateSelection();
        },
      );
      card.dataset.style = s.id;
      const setHover = (on: boolean) => {
        const st = cardState.get(s.id);
        if (!st) return;
        st.hovered = on;
        if (effectiveMotion() === 'reduced') {
          st.openProgress = on ? 1 : 0;
          paintCard(s.id);
        }
      };
      card.addEventListener('mouseenter', () => setHover(true));
      card.addEventListener('mouseleave', () => setHover(false));
      card.addEventListener('focusin', () => setHover(true));
      card.addEventListener('focusout', () => setHover(false));
      grid.append(card);
    }

    const summary = el('p', { className: 'bg-onboard__summary' });
    body.replaceChildren(
      el('p', {
        className: 'bg-onboard__lead',
        text: 'Step 1 of 3 · What type of box do you want to make?',
      }),
      grid,
      summary,
    );
    updateSelection();

    // The box opening under the pointer, frame by frame (the turn plays itself).
    if (effectiveMotion() !== 'reduced') {
      let prevMs = performance.now();
      const tick = (now: number) => {
        if (disposed) return;
        const dt = Math.min(0.1, (now - prevMs) / 1000);
        prevMs = now;
        for (const s of BOX_STYLES) {
          const st = cardState.get(s.id);
          if (!st) continue;
          const target = st.hovered ? 1 : 0;
          if (st.openProgress !== target) {
            const speed = 3.6;
            st.openProgress =
              target > st.openProgress
                ? Math.min(1, st.openProgress + dt * speed)
                : Math.max(0, st.openProgress - dt * speed);
          }
          paintCard(s.id);
        }
        animRaf = requestAnimationFrame(tick);
      };
      animRaf = requestAnimationFrame(tick);
    }
  }

  function renderStepSize() {
    stopCardTimers();
    const m = styleMeta(chosenStyle);
    const u = host.getUnits();
    const totalSteps = m.decoratable ? 3 : 2;

    const modeSwitch = segmentedControl<'stock' | 'exact'>({
      label: 'Sizing mode',
      options: [
        { value: 'stock', label: 'Use a stock size' },
        { value: 'exact', label: 'I know my exact size' },
      ],
      value: sizeMode,
      onChange: (v) => {
        sizeMode = v;
        renderStepSize();
      },
    });

    const content = el('div', { className: 'bg-onboard__size-body' });

    if (sizeMode === 'stock') {
      const presets = stockPresetsFor(m);
      const grid = el('div', { className: 'bg-onboard__presets' });
      const paintCards = () => {
        for (const node of Array.from(grid.children) as HTMLElement[]) {
          node.classList.toggle('bg-onboard__preset--active', node.dataset.preset === chosenPresetId);
        }
      };
      for (const p of presets) {
        const card = makeCard(
          'bg-onboard__preset',
          [
            el('div', { className: 'bg-onboard__card-title', text: p.name }),
            el('div', {
              className: 'bg-onboard__preset-dims',
              text: `${u.format(p.l)} × ${u.format(p.w)} × ${u.format(p.h)}`,
            }),
            el('p', { className: 'bg-onboard__card-desc', text: p.note }),
          ],
          () => {
            chosenPresetId = p.id;
            paintCards();
          },
        );
        card.dataset.preset = p.id;
        grid.append(card);
      }
      paintCards();
      content.append(grid);
    } else {
      const lim = m.limits;
      const measureSwitch = segmentedControl<DimMode>({
        label: 'Measure from',
        options: [
          { value: 'inside', label: 'Inside space' },
          { value: 'outside', label: 'Outside size' },
        ],
        value: dimMode,
        onChange: (v) => {
          dimMode = v;
        },
      });
      const lenSlider = sliderRow({
        label: 'Length',
        min: lim.minInnerL,
        max: lim.maxInnerL,
        step: 1,
        value: clamp(customL, lim.minInnerL, lim.maxInnerL),
        unit: 'mm',
        format: (v) => u.format(v),
        parse: (typed, raw) => u.parse(typed, raw),
        onInput: (v) => {
          customL = v;
        },
      });
      const widSlider = sliderRow({
        label: 'Width',
        min: lim.minInnerW,
        max: lim.maxInnerW,
        step: 1,
        value: clamp(customW, lim.minInnerW, lim.maxInnerW),
        unit: 'mm',
        format: (v) => u.format(v),
        parse: (typed, raw) => u.parse(typed, raw),
        onInput: (v) => {
          customW = v;
        },
      });

      const heightSlider = sliderRow({
        label: 'Height',
        min: lim.minInnerH,
        max: lim.maxInnerH,
        step: 1,
        value: clamp(customH, lim.minInnerH, lim.maxInnerH),
        unit: 'mm',
        format: (v) => u.format(v),
        parse: (typed, raw) => u.parse(typed, raw),
        onInput: (v) => {
          customH = v;
        },
      });
      content.append(el('div', { className: 'bg-onboard__exact' }, [measureSwitch, lenSlider, widSlider, heightSlider]));
    }

    nextBtn.setLabel(m.decoratable ? 'Next: Lid' : 'Create box');
    body.replaceChildren(
      el('p', {
        className: 'bg-onboard__lead',
        text: `Step 2 of ${totalSteps} · Do you know the size you need? (You can change it anytime.)`,
      }),
      modeSwitch,
      content,
    );
  }

  function renderStepLid() {
    stopCardTimers();
    const grid = el('div', { className: 'bg-onboard__choices' });
    const options: { id: GuidedLidChoice; title: string; desc: string }[] = [
      {
        id: 'plain',
        title: 'Plain lid',
        desc: 'Clean, smooth top in two contrasting colors — ready to slice and print right away.',
      },
      {
        id: 'decorated',
        title: 'Pattern, custom text & icon',
        desc: 'Starts with a contrasting pattern, starter text, and icon already on the lid, plus a quick guide to editing in Lid design mode.',
      },
    ];

    const paint = () => {
      for (const node of Array.from(grid.children) as HTMLElement[]) {
        node.classList.toggle('bg-onboard__card--active', node.dataset.lid === lidChoice);
      }
    };

    for (const o of options) {
      const card = makeCard(
        'bg-onboard__card',
        [
          el('div', { className: 'bg-onboard__card-title', text: o.title }),
          el('p', { className: 'bg-onboard__card-desc', text: o.desc }),
        ],
        () => {
          lidChoice = o.id;
          paint();
        },
      );
      card.dataset.lid = o.id;
      grid.append(card);
    }
    paint();

    nextBtn.setLabel('Create box');
    body.replaceChildren(
      el('p', {
        className: 'bg-onboard__lead',
        text: 'Step 3 of 3 · Would you like a plain or decorated lid?',
      }),
      grid,
    );
  }

  function render() {
    if (mode === 'welcome') {
      renderWelcome();
      return;
    }
    closeWelcomeBtn.hidden = true;
    footerNav.hidden = false;
    backBtn.setLabel(step === 0 ? 'Back' : 'Previous');
    if (step === 0) renderStepBoxType();
    else if (step === 1) renderStepSize();
    else renderStepLid();
  }

  render();
}
