// "Help me choose": a few questions about the magnet, for someone who does not know the words yet.
// Every answer is a setting on the left too; nothing here is needed to make a magnet.
import { button, buttonGrid, dialog, el, numberField, segmentedControl } from '@vostok/ui-kit';
import {
  MAGNET_PRESETS,
  type MagnetMode,
  type MagnetPreset,
  type MagnetShapeKind,
  type ProductType,
  type SliderLayout,
} from '../types';

export interface WizardResult {
  productType: ProductType;
  sliderLayout?: SliderLayout;
  mode: MagnetMode;
  /** Absent for magnetic sheet. */
  shape?: MagnetShapeKind;
  /** Absent when the customer closed the last question: the size stays as it is. */
  preset?: Omit<MagnetPreset, 'id' | 'label'>;
}

/** One question with a big button for each answer. Null: closed without one. */
function ask<T>(title: string, answers: { value: T; label: string; detail: string }[]): Promise<T | null> {
  return new Promise((resolve) => {
    let picked: T | null = null;
    const handle = dialog({
      title,
      content: el('div', { className: 'mg-stack' }, answers.map(({ value, label, detail }) => el('div', { className: 'mg-answer' }, [
        button({ label, block: true, emphasis: 'secondary', onClick: () => { picked = value; handle.close(); } }),
        el('p', { className: 'vl-hint', text: detail }),
      ]))),
      onClose: () => resolve(picked),
      actions: [{ label: 'Cancel' }],
    });
  });
}

/** Which magnet they bought: a stock size, or their own. */
function askMagnet(shape: MagnetShapeKind): Promise<Pick<WizardResult, 'shape' | 'preset'>> {
  return new Promise((resolve) => {
    let preset: WizardResult['preset'];
    let asking = false;
    const grid = el('div');
    const showSizes = () => grid.replaceChildren(buttonGrid({
      columns: 2,
      buttons: MAGNET_PRESETS.filter((p) => p.shape === shape).map((p) => button({
        label: p.label,
        onClick: () => { preset = p; sizes.close(); },
      })),
    }));
    showSizes();
    const sizes = dialog({
      title: 'Which magnet do you have?',
      content: el('div', { className: 'mg-stack' }, [
        segmentedControl<MagnetShapeKind>({
          options: [{ value: 'disc', label: 'Disc' }, { value: 'block', label: 'Block' }],
          value: shape,
          onChange: (v) => { shape = v; showSizes(); },
        }),
        grid,
      ]),
      onClose: () => { if (!asking) resolve({ shape, preset }); },
      actions: [{ label: 'Another size', onClick: () => { asking = true; void askSize(shape).then((own) => resolve({ shape, preset: own })); } }],
    });
  });
}

function askSize(shape: MagnetShapeKind): Promise<WizardResult['preset']> {
  return new Promise((resolve) => {
    let preset: WizardResult['preset'];
    const field = (label: string, value: number, max: number, min = 3) =>
      numberField({ label, value, min, max, step: 0.1, unit: 'mm' });
    const across = field(shape === 'disc' ? 'Diameter' : 'Width', shape === 'disc' ? 10 : 20, shape === 'disc' ? 40 : 60);
    const length = field('Length', 10, 60);
    const height = field('Height', 2, 6, 0.5);
    dialog({
      title: 'Your magnet',
      content: el('div', { className: 'mg-fields' }, [across, ...(shape === 'block' ? [length] : []), height]),
      onClose: () => resolve(preset),
      actions: [{
        label: 'Use this size',
        primary: true,
        onClick: () => {
          preset = shape === 'disc'
            ? { shape, diameter: across.getValue(), height: height.getValue() }
            : { shape, x: across.getValue(), y: length.getValue(), height: height.getValue() };
        },
      }],
    });
  });
}

/** Ask, one question at a time. Null: closed before there was an answer to use. */
export async function openMagnetWizard(current: { shape: MagnetShapeKind }): Promise<WizardResult | null> {
  const productType = await ask<ProductType>('What do you want to make?', [
    { value: 'magnet', label: 'Fridge magnet', detail: 'One piece that sticks to the fridge.' },
    { value: 'slider', label: 'Magnetic slider', detail: 'Two pieces that click as they slide over each other.' },
  ]);
  if (!productType) return null;

  if (productType === 'slider') {
    const sliderLayout = await ask<SliderLayout>('How many magnets in each half?', [
      { value: 4, label: '4 magnets', detail: 'Small, with one firm click.' },
      { value: 6, label: '6 magnets', detail: 'The usual choice: two clicks.' },
      { value: 8, label: '8 magnets', detail: 'Long, with three clicks and the strongest hold.' },
    ]);
    if (!sliderLayout) return null;
    return { productType, sliderLayout, mode: 'glue-on', ...(await askMagnet(current.shape)) };
  }

  const mode = await ask<MagnetMode>('How should it stick?', [
    { value: 'glue-on', label: 'Glued-in magnet', detail: 'A pocket in the back. Glue the magnet in after printing.' },
    { value: 'embedded', label: 'Sealed-in magnet', detail: 'The print pauses once, you drop the magnet in, and it closes over.' },
    { value: 'none', label: 'Magnetic sheet', detail: 'A flat back, for adhesive magnetic sheet.' },
  ]);
  if (!mode) return null;
  return { productType, mode, ...(mode === 'none' ? {} : await askMagnet(current.shape)) };
}
