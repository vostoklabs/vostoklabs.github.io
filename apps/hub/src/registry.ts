// Generator & seller-tool registry types, matching generators.json schema.

import type { BRAND } from '@vostok/brand';

/** A key of `BRAND.urls`, so the registry names a link and never holds the address itself. */
export type BrandUrlKey = keyof typeof BRAND.urls;

export type MakeProcess = '3d-print' | 'laser';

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
  /** Where the site keeps the app as one HTML file, `/downloads/<app folder>.html`, outside the
   *  app's own folder so the installed app never stores it: its page's Download HTML file button.
   *  The deploy builds it there with the app's `build:offline` (scripts/site-downloads.mjs). No
   *  address, no button. */
  offlineUrl?: string;
  /** Installs as a desktop app and works offline: the deploy gives it a manifest and an offline
   *  copy (scripts/site-install.mjs), and its page here an Install app button. Needs icons at
   *  public/app-icons/<route>-192.png and -512.png. */
  installable?: boolean;
  /** An installable app's own project file type, without the dot ('vlbox'): the installed app
   *  opens it on a double-click. The same as the app's ProjectShape.fileType. */
  projectFile?: string;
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
}
