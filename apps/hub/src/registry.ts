// Generator & seller-tool registry types, matching generators.json schema.

import type { BRAND } from '@vostok/brand';

/** A key of `BRAND.urls`, so the registry names a link and never holds the address itself. */
export type BrandUrlKey = keyof typeof BRAND.urls;

export type MakeProcess = '3d-print' | 'laser';

export interface GeneratorStats {
  /** MakerLab / browser export count (e.g. '18.4k'), shown when recorded. */
  exports?: string;
  /** Verified MakerWorld listing download count (e.g. '5.3k'). */
  downloads?: string;
  /** Verified MakerWorld likes count (e.g. '4.6k'). */
  likes?: string;
  /** Concise capability or series proof when export/download counter is omitted. */
  highlight?: string;
}

export type CatalogueCategory = 'boxes' | 'fidgets-gifts' | 'desk-home';

export interface CatalogueModel {
  id: string;
  name: string;
  category: CatalogueCategory;
  blurb?: string;
  /** Cover file name in /thumbs/ (compiled to WebP by images-plugin.ts). */
  thumb: string;
  /** Optional second-angle cover file name in /thumbs/ shown on hover. */
  hoverThumb?: string;
  /** Numeric MakerWorld model id (appended to BRAND.urls.makerworldModel), or omitted for profile link. */
  mwId?: string;
  /** Short uppercase trait pill on the photo stage (e.g. 'Best seller', 'Print-in-place'). */
  badge?: string;
  downloads: string;
  prints?: string;
  likes?: string;
  spec?: string;
  /** Optional live generator id (e.g. 'box-generator', 'keycap') for an interactive customiser bridge. */
  generatorId?: string;
  generatorLabel?: string;
}

export interface Generator {
  id: string;
  name: string;
  route: 'mw' | 'app' | 'both';
  status: 'live' | 'coming-soon';
  blurb: string;
  mwUrl?: string;
  appUrl?: string;
  external?: boolean;
  /** Cover file name in /thumbs/, when it is not <id>.png. */
  thumb?: string;
  /** What it makes, as topic ids from `src/site/topics.ts`. The first is its home topic. */
  topics: string[];
  /** How what it makes is made. A list when the app does both; the card names the first
   *  first. */
  process: MakeProcess | MakeProcess[];
  /** Position on the home page's featured shelf; absent = not featured. */
  featured?: number;
  /** The product page's opening paragraph. Falls back to the blurb. */
  intro?: string;
  /** The product page's feature list: a title, or a title and the line under it. No list, no block. */
  features?: (string | [title: string, line: string])[];
  /** The product page's gallery after the thumbnail: photos, app shots, the intro film. */
  media?: Media[];
  /** The design's own lifetime licence, if it is sold on its own. */
  lifetimeLicence?: BrandUrlKey;
  /** The app as one HTML file, `<app folder>.html`, behind its page's Download HTML file button:
   *  an asset of the release at `BRAND.urls.appFiles`, which the deploy builds with the app's
   *  `build:offline` and uploads (scripts/app-files.mjs). No file, no button. */
  offlineFile?: string;
  /** Installs as a desktop app and works offline: the deploy gives it a manifest and an offline
   *  copy (scripts/site-install.mjs), and its page here an Install app button. Needs icons at
   *  public/app-icons/<route>-192.png and -512.png. */
  installable?: boolean;
  /** An installable app's own project file type, without the dot ('vlbox'): the installed app
   *  opens it on a double-click. The same as the app's ProjectShape.fileType. */
  projectFile?: string;
  /** Real download, like, export, or capability proof shown on cards and product pages. */
  stats?: GeneratorStats;
}

export interface Media {
  type: 'image' | 'video';
  /** Site path, e.g. /media/keycap/all-sizes.jpg. */
  src: string;
  /** What the picture shows; also the strip's label. */
  alt: string;
  /** A video's still frame. */
  poster?: string;
}

export interface SellerTool {
  id: string;
  name: string;
  status: 'live' | 'coming-soon';
  blurb: string;
  appUrl?: string;
  /** A live tool's cover file name in /thumbs/, when it is not <id>.png. */
  thumb?: string;
}

export interface Registry {
  generators: Generator[];
  sellerTools: SellerTool[];
  catalogueModels: CatalogueModel[];
}
