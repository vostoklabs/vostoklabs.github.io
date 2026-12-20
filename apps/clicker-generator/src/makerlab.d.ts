declare module 'virtual:makerlab' {
  import type { HostExportOptions, HostExportResult } from '@vostok/export/makerlab';

  export const MAKERLAB: boolean;
  export function isEmbedded(): boolean;
  /** The handshake: one live SDK per iframe. A later call returns the handshake in flight or
   *  connected; only a failed or dropped one is replaced, by one fresh attempt per call. */
  export function initMakerlab(hooks?: {
    onDisconnect?: () => void;
  }): Promise<object | null>;
  export function isReady(): boolean;
  export function can(capability: string): boolean;
  /** True when the handshake failed because the host has outgrown this build's SDK. */
  export function needsUpdate(): boolean;
  export function sdkExport(options: HostExportOptions): Promise<HostExportResult>;
  /** True when MakerLab's own export window ended the export: a choice, not a failure. */
  export function isExportCancelled(outcome: unknown): boolean;
  export function sdkToast(options: {
    message: string;
    type?: 'success' | 'info' | 'warning' | 'error';
  }): Promise<void>;

  // ---- paid features ----
  // Both answer false in the public build's stub, so app code can import them unconditionally.
  export const SELLER_PACK: string;
  export function isUnlocked(key: string): boolean;
  export function paymentInfo(key: string): unknown | null;
  export function isUserCancelled(err: unknown): boolean;
  export function ensureAccess(key: string): Promise<boolean>;
  export function formatPrice(price: unknown): string;
  export function currentPrice(key: string): {
    current: string;
    original: string | null;
    endsAt: number | null;
  } | null;
}

/**
 * The paid features (`apps/clicker-generator/src/pro/`), behind the same kind of seam as the
 * host glue above.
 *
 * The implementation is gitignored — it is what people are paying for, and this repo is
 * public — so this declaration is what lets `mount.ts` import it and typecheck in a clone
 * that has no `src/pro/` at all. In every non-MakerWorld build the module resolves to an
 * inline stub whose functions do nothing (see the makerlab plugin in vite.config.ts), and
 * the branch that calls it is fenced behind `MAKERLAB` on top of that.
 */
declare module 'virtual:pro-pack' {
  import type { BuildParams, ClickerPart, RGB, Ring } from './types';

  /** The seams the paid panel reaches the generator through. Deliberately narrow: the panel
   *  renders into elements the shell already owns, and asks the shell to do anything that
   *  touches the worker or the viewer. */
  export interface ProDeps {
    /** Where the panel draws itself — an empty div the sidebar already lays out. */
    host: HTMLElement;
    /** Where the licence draws itself. The shell keeps it on top of the sidebar until the
     *  licence is held, then moves it to the head of `host`'s category; the panel only draws
     *  it, as a buy button or as the licence card. */
    ctaHost?: HTMLElement;
    /** Current design state. */
    getState(): {
      importMode: string;
      fontId: string;
      separateLetters: boolean;
      palette: { filamentRgb: RGB }[];
      params: BuildParams;
    };
    /** Set the status line, the same one the build writes to. */
    setStatus(msg: string): void;
    /** Build ONE clicker off the main thread and resolve its parts. The worker is the shell's,
     *  and correlates answers by request id. Rejects, in the first line of the worker's message,
     *  when the build fails; the status line is left to the caller. */
    buildOne(
      regions: { filamentRgb: RGB; coverage: number; rings: Ring[]; partName: string }[],
      outline: Ring[],
      params: BuildParams,
    ): Promise<{ parts: ClickerPart[]; warnings: string[] }>;
    /** Put a finished set of parts on screen and make them what Export exports. */
    showParts(parts: ClickerPart[]): void;
    /** Ask the shell to rebuild the single clicker, after a paid parameter changed. */
    rebuild(): void;
  }

  export interface ProPanel {
    /** Re-read app state (called on every store change). */
    refresh(): void;
    /**
     * Ask whether the shape editor may open. Resolves true only when access is verified.
     *
     * The editor is opened from the base-shape picker, so the shell needs a way to ask without
     * importing the private module.
     */
    gateShape(): Promise<boolean>;
    /** Everything this panel put outside its own host element. */
    destroy(): void;
    /** Post-export commercial licence nudge (first export: modal; later exports: corner card). */
    afterExport(): void;
    /** Paid additions to `BuildParams`, merged by the shell on every build. Empty when
     *  nothing paid is switched on, which is also what the public stub always returns. */
    paramsPatch(): Partial<BuildParams>;
  }

  export function mountProFeatures(deps: ProDeps): ProPanel;
}
