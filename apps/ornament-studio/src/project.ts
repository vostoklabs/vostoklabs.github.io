// Save and Load: the whole design as a project file (the kit's `markProject` / `readProjectFile`),
// as every generator has. It carries everything a link could not: the words and the names as
// typed, the added texts, the symbols, a logo's own picture, a drawn outline and a drawn rib.
//
// The file is `{ app, settings, assets }`: `settings` exactly as undo keeps them, `assets` the
// pictures they point to (kept out of the settings so each undo step stays small). Loading checks
// the file, puts its pictures back, then hands the settings to the app's one state path.
import { downloadFile } from '@vostok/export';
import { markProject, readProjectFile, toast, type ProjectShape } from '@vostok/ui-kit';
import { coerceSettings, type OrnamentSettings } from './state';

export const PROJECT_FILE: ProjectShape = { app: 'ornament-studio', keys: ['settings'] };

/** The pictures a design points to, saved beside its settings, and how they come back. */
export interface ProjectAssets {
  of(s: OrnamentSettings): Record<string, unknown>;
  restore(assets: unknown): Promise<void>;
}

export interface ProjectOptions {
  /** The settings on screen. */
  get(): OrnamentSettings;
  /** Loaded settings, already coerced: the app's one state path (`syncControls`, one undo step). */
  apply(s: OrnamentSettings): void;
  /** The file's name, without its extension. */
  name(s: OrnamentSettings): string;
  assets?: ProjectAssets;
}

export function projectFile(o: ProjectOptions) {
  return {
    save(): void {
      const s = o.get();
      const project = { settings: s, assets: o.assets?.of(s) ?? {} };
      downloadFile(JSON.stringify(markProject(PROJECT_FILE, project)), `${o.name(s)}-ornament.json`, 'application/json');
      toast('Project saved', { kind: 'ok' });
    },
    /** A file from another app, or one that is not a project, gets one message and changes nothing. */
    load(file?: File): void {
      if (!file) return;
      void readProjectFile(file, async (data) => {
        const { settings, assets } = data as { settings?: unknown; assets?: unknown };
        if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new Error('no settings in the file');
        const next = coerceSettings(settings);
        await o.assets?.restore(assets ?? {});
        o.apply(next);
        toast('Project loaded', { kind: 'ok' });
      }, PROJECT_FILE);
    },
  };
}
