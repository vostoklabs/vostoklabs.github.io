import { minPlateThickness, type TopperSettings } from '../state';

/** The first layer of every profile the file can carry, mm, whatever the layers above it are. */
export const FIRST_LAYER = 0.2;

/** Snap the plate + halo band heights onto layer boundaries so no-AMS pauses land cleanly: the
 *  first layer, then whole layers above it. */
export function snapLayers(base: number, halo: number, layerHeight: number): { base: number; halo: number } {
  const lh = layerHeight > 0 ? layerHeight : 0.2;
  return {
    base: FIRST_LAYER + Math.max(0, Math.round((base - FIRST_LAYER) / lh)) * lh,
    halo: Math.max(1, Math.round(halo / lh)) * lh,
  };
}

type BandParams = Pick<
  TopperSettings,
  | 'penPath'
  | 'plateThickness'
  | 'haloThickness'
  | 'layerHeight'
  | 'printMode'
  | 'colorScheme'
  | 'barrelDia'
  | 'boreClearance'
  | 'wallThickness'
  | 'holeShape'
  | 'style'
  | 'textThickness'
>;

/**
 * Where the builder stacks the colour bands, mm: the body's top face, the halo band's
 * height, and where the letters start.
 *
 * The body is not always the Plate thickness slider. Inside the name or straight
 * through, it is held up to the height the bore needs — 14.3 mm for a BIC against the
 * slider's 5 — and in a manual-swap print every band is snapped to whole layers. The
 * builder stacks the parts on these numbers and the pause readout reads them, so the
 * swap it names is the layer the next colour actually starts on. It once read the
 * slider instead and sent people to swap filament 9 mm too low.
 */
export function bandHeights(params: BandParams): { plateT: number; haloT: number; letterZ: number } {
  const body = params.penPath === 'collar'
    ? params.plateThickness
    : Math.max(params.plateThickness, minPlateThickness(params));
  const { base, halo } = params.printMode === 'noams'
    ? snapLayers(body, params.haloThickness, params.layerHeight)
    : { base: body, halo: params.haloThickness };
  return {
    plateT: base,
    haloT: halo,
    letterZ: base + (params.colorScheme === 'plate-halo-text' ? halo : 0),
  };
}

/** The Z heights at which the printer pauses for a manual filament swap — those of the
 *  manual-swap build, whose bands are snapped to the layer height. */
export function noAmsPauses(params: BandParams): { z: number; label: string }[] {
  if (params.style !== 'raised' || params.colorScheme === 'single') return [];
  const { plateT, letterZ } = bandHeights({ ...params, printMode: 'noams' });
  if (params.colorScheme === 'plate-halo-text') {
    return [
      { z: plateT, label: 'outline' },
      { z: letterZ, label: 'letters' },
    ];
  }
  return [{ z: letterZ, label: 'letters' }];
}

/** Where the filament is changed by hand, lowest first: none with an AMS. */
export const handPauses = (params: BandParams) => (params.printMode === 'noams' ? noAmsPauses(params) : []);

/** The line under the print-mode control: where the printer pauses, or nothing. */
export function pauseText(params: BandParams): string {
  const pauses = handPauses(params);
  // As many decimals as the height has: on a 0.12 or 0.28 mm layer it is not a whole tenth.
  const at = pauses.map((p) => `${p.z.toFixed(Math.round(p.z * 100) % 10 ? 2 : 1)} mm for the ${p.label}`);
  return at.length ? `The printer pauses at ${at.join(', then at ')}.` : '';
}
