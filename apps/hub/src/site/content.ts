// The registry, read once, and the questions every page asks of it.

import { BRAND } from '@vostok/brand';
import registryData from '../../../../generators.json';
import type { CatalogueModel, Generator, MakeProcess, Registry, SellerTool } from '../registry';
import { largeFor, thumbFor } from './pictures';
import { TOPICS, type Topic } from './topics';

export const registry = registryData as unknown as Registry;

export const live = registry.generators.filter((g) => g.status === 'live');
export const sellerTools: SellerTool[] = registry.sellerTools;
/** The seller tools you can open now, and the ones on the way. */
export const liveTools = sellerTools.filter((t) => t.status === 'live');
export const soonTools = sellerTools.filter((t) => t.status !== 'live');
export const toolHref = (t: SellerTool) => t.appUrl ?? `/${t.id}/`;
export const toolThumbPath = (t: SellerTool) => thumbFor(t.thumb ?? `${t.id}.png`);

export const isApp = (g: Generator) => g.route === 'app' || g.route === 'both';
export const isMw = (g: Generator) => g.route === 'mw' || g.route === 'both';
/** Its processes as a list, however the registry wrote them. */
export const processesOf = (g: Generator): MakeProcess[] => (Array.isArray(g.process) ? g.process : [g.process]);

/** Web apps (including the ones also on MakerWorld), then the MakerWorld-only listings. */
export const webApps = live.filter(isApp);
export const mwOnly = live.filter((g) => g.route === 'mw');

export const featured = live
  .filter((g) => g.featured)
  .sort((a, b) => (a.featured ?? 0) - (b.featured ?? 0));

const mwIdNum = (g: Generator) => Number(g.mwUrl?.match(/\/(\d+)(?:$|[/?#])/)?.[1] ?? 0);

/** Non-featured browser web apps in chronological order (newest first). */
export const chronoWebApps = [...webApps].reverse().filter((g) => !g.featured);

/** MakerWorld-only parametric models, newest first. */
export const chronoMwOnly = [...mwOnly].sort((a, b) => mwIdNum(b) - mwIdNum(a)).filter((g) => !g.featured);

export const productPath = (g: Generator) => `/generators/${g.id}/`;
export const topicPath = (t: Topic) => `/make/${t.id}/`;
export const thumbPath = (g: Generator) => thumbFor(g.thumb ?? `${g.id}.png`);
export const thumbLargePath = (g: Generator) => largeFor(g.thumb ?? `${g.id}.png`);

export function appHref(g: Generator): string | null {
  if (!isApp(g)) return null;
  return g.appUrl ?? `/${g.id}/`;
}

export function mwHref(g: Generator): string | null {
  if (!isMw(g)) return null;
  return g.mwUrl && !g.mwUrl.startsWith('TODO') ? g.mwUrl : BRAND.urls.makerworld;
}

export function inTopic(t: Topic): Generator[] {
  return live.filter((g) => g.topics.includes(t.id));
}

export const topicById = (id: string) => TOPICS.find((t) => t.id === id);

/** Other generators sharing a topic, nearest first. */
export function related(g: Generator, max = 4): Generator[] {
  const seen = new Set([g.id]);
  const out: Generator[] = [];
  for (const id of g.topics) {
    for (const other of live) {
      if (out.length >= max) return out;
      if (seen.has(other.id) || !other.topics.includes(id)) continue;
      seen.add(other.id);
      out.push(other);
    }
  }
  return out;
}

/** What to look at next: the ones sharing a topic first, then the web apps, then the rest. */
export function moreLike(g: Generator, max = 8): Generator[] {
  const near = related(g, max);
  const seen = new Set([g.id, ...near.map((o) => o.id)]);
  const rest = [...webApps, ...mwOnly].filter((o) => !seen.has(o.id));
  return [...near, ...rest].slice(0, max);
}

export const catalogueModels: CatalogueModel[] = registry.catalogueModels ?? [];

const parseCount = (raw?: string): number => {
  if (!raw) return -1;
  const m = /^(\d+(?:\.\d+)?)\s*(k)?/i.exec(raw.trim());
  if (!m) return -1;
  return Number(m[1]) * (m[2] ? 1000 : 1);
};

/** All live browser generators: featured flagships first, then verified highest-download apps, then newest chronological. */
export const allWebApps: Generator[] = [
  ...featured,
  ...[...chronoWebApps].sort((a, b) => {
    const da = parseCount(a.stats?.downloads ?? a.stats?.exports);
    const db = parseCount(b.stats?.downloads ?? b.stats?.exports);
    return db - da;
  }),
];

export const catalogueHref = (m: CatalogueModel): string =>
  m.mwId ? `${BRAND.urls.makerworldModel}${m.mwId}` : BRAND.urls.makerworld;

export const fmtPrice = (n: number) => `$${n.toLocaleString('en-US')}`;

export { TOPICS };
