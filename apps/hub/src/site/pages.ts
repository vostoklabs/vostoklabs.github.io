// Every page of the site: its address, its title and description, and the blocks it is
// built from. Adding a generator or a topic to the data adds its page here by itself.

import { BRAND } from '@vostok/brand';
import { el, ICONS, linkButton } from '@vostok/ui-kit';
import type { Generator } from '../registry';
import {
  breadcrumb, cardGrid, faqList, featuredGrid, homeTopicOf, licenceBand, mobileActionBar,
  liveToolCard, productCard, productLayout, section, supportStrip, toolCard, topBar, topicTiles,
} from './blocks';
import { catalogueShowcase } from './catalogue-block';
import {
  allWebApps, appHref, catalogueModels, fmtPrice, inTopic, live, liveTools, moreLike,
  productPath, soonTools, thumbLargePath, TOPICS, topicPath, webApps,
} from './content';
import { FAQ } from './faq';
import { licencesPageContent, licenceTermsPageContent } from './licences-view';
import type { Topic } from './topics';

export interface Page {
  path: string;
  title: string;
  description: string;
  /** Social preview cover path relative to the hub origin (falls back to a studio cover). */
  image?: string;
  /** An app's manifest, so the page can install that app (its Install app button). */
  manifest?: string;
  render(): HTMLElement[];
}

type Block = HTMLElement | null | false;
const blocks = (list: Block[]) => list.filter(Boolean) as HTMLElement[];

const s = BRAND.pricing.subscription;

function home(): Page {
  return {
    path: '/',
    title: `${BRAND.name}: generators for things you print and cut`,
    description: `Free browser generators and ${BRAND.stats.makerworldModels}+ MakerWorld models for keychains, boxes, signs, fidgets and laser cuts. Customise, download, print. Commercial licences for sellers.`,
    render: () => blocks([
      topBar(),
      section({ id: 'featured', title: 'Featured generators', className: 'hub-section--tight' }, [featuredGrid()]),
      section({
        id: 'all-generators',
        title: `All generators · ${allWebApps.length}`,
        className: 'hub-shelf',
        aside: el('div', { className: 'hub-controls', attrs: { 'data-home-controls': '' } }),
      }, [
        el('div', { attrs: { 'data-all-generators': '' } }, [
          cardGrid(allWebApps.map((g) => productCard(g, { allShelf: true })), 'hub-grid--4'),
        ]),
        el('p', { className: 'hub-empty', text: 'Nothing matches that search.', attrs: { 'data-all-empty': '', hidden: '' } }),
      ]),
      catalogueModels.length > 0 && section({
        id: 'catalogue',
        eyebrow: 'MakerWorld Catalogue · @Vostok_Labs',
        title: 'Best-performing models on MakerWorld',
        lead: `Proven ready-to-print and parametric favourites across ${BRAND.stats.makerworldModels} published models. Free to download and print for yourself — and all cleared for commercial sale under Membership.`,
        aside: linkButton({
          label: '@Vostok_Labs on MakerWorld',
          href: BRAND.urls.makerworld,
          icon: ICONS.zap,
          emphasis: 'secondary',
          external: true,
        }),
      }, [
        catalogueShowcase(catalogueModels),
      ]),
    ]),
  };
}

function catalogue(): Page {
  return {
    path: '/make/',
    title: `Generators & Catalogue · ${BRAND.name}`,
    description: `Every ${BRAND.name} generator and top MakerWorld models: web apps that run in your browser, and proven ready-to-print designs.`,
    render: () => blocks([
      section({
        title: 'Generators',
        level: 'h1',
        lead: 'Free for personal use. Web apps run in your browser; MakerWorld models download and print straight from MakerWorld.',
        aside: el('div', { className: 'hub-search', attrs: { 'data-catalogue-search': '' } }),
      }, [
        el('div', { className: 'hub-filter', attrs: { 'data-catalogue-filter': '' } }),
      ]),
      section({ id: 'web-apps', title: `Web apps · ${webApps.length}`, lead: 'Run right here in your browser, with a live preview.', className: 'hub-shelf' }, [
        cardGrid(webApps.map((g) => productCard(g))),
      ]),
      el('p', { className: 'hub-container hub-empty', text: 'Nothing matches that search.', attrs: { 'data-empty': '', hidden: '' } }),
      catalogueModels.length > 0 && section({
        id: 'catalogue',
        eyebrow: 'MakerWorld Catalogue · @Vostok_Labs',
        title: 'Best-performing models on MakerWorld',
        lead: `Proven ready-to-print and parametric favourites across ${BRAND.stats.makerworldModels} published models.`,
        aside: linkButton({
          label: '@Vostok_Labs on MakerWorld',
          href: BRAND.urls.makerworld,
          icon: ICONS.zap,
          emphasis: 'secondary',
          external: true,
        }),
      }, [
        catalogueShowcase(catalogueModels),
      ]),
    ]),
  };
}

function tools(): Page {
  return {
    path: '/tools/',
    title: `Tools · ${BRAND.name}`,
    description: 'Free tools for people who make and sell prints: they run in your browser.',
    render: () => blocks([
      section({ title: 'Tools', level: 'h1', lead: 'For making and selling what you print. They run in your browser.' }, [
        cardGrid(liveTools.map(liveToolCard)),
      ]),
      soonTools.length > 0 && section({ id: 'coming-soon', title: `Coming soon · ${soonTools.length}`, lead: 'More tools, on the way.' }, [
        cardGrid(soonTools.map(toolCard), 'hub-grid--compact'),
      ]),
      section({ title: 'Selling what you print?' }, [licenceBand()]),
    ]),
  };
}

function topicPage(t: Topic): Page {
  const items = inTopic(t);
  return {
    path: topicPath(t),
    title: `${t.name} generators · ${BRAND.name}`,
    description: `${t.line} ${items.length} free generators: customise in your browser or on MakerWorld, then print.`,
    render: () => [
      section({ className: 'hub-section--crumbs' }, [breadcrumb([['Generators', '/'], [t.name]])]),
      section({ title: t.name, level: 'h1', lead: t.line }, [cardGrid(items.map((g) => productCard(g)))]),
      section({ title: 'Selling what you make?' }, [licenceBand()]),
      section({ title: 'Make something else' }, [topicTiles(TOPICS.filter((o) => o.id !== t.id))]),
    ],
  };
}

function productPage(g: Generator): Page {
  const topic = homeTopicOf(g);
  return {
    path: productPath(g),
    title: `${g.name} · ${BRAND.name}`,
    description: g.blurb,
    image: thumbLargePath(g),
    manifest: g.installable ? `${appHref(g)}manifest.webmanifest` : undefined,
    render: () => blocks([
      section({ className: 'hub-section--crumbs' }, [breadcrumb([['Generators', '/'], ...(topic ? [[topic.name, topicPath(topic)] as [string, string]] : []), [g.name]])]),
      section({ className: 'hub-product' }, [productLayout(g, moreLike(g))]),
      mobileActionBar(g),
    ]),
  };
}

function licences(): Page {
  return {
    path: '/licences/',
    title: `Licences and pricing · ${BRAND.name}`,
    description: `Personal use is free. Selling prints needs a commercial licence: a membership for the whole catalogue from ${fmtPrice(s.month)}/month, or a lifetime licence for one generator.`,
    render: () => licencesPageContent(),
  };
}

function licenceTerms(): Page {
  return {
    path: BRAND.urls.licenseTermsPath,
    title: `Commercial licence terms · ${BRAND.name}`,
    description: `Plain-English commercial terms for ${BRAND.name} Membership and Per-Generator Lifetime Commercial Licences.`,
    render: () => licenceTermsPageContent(),
  };
}

function faq(): Page {
  return {
    path: '/faq/',
    title: `Questions · ${BRAND.name}`,
    description: 'Answers about licences, accounts, files and the difference between the web apps and the MakerWorld listings.',
    render: () => [
      section({ title: 'Questions', level: 'h1', lead: 'Licences, accounts and files.' }, [faqList(FAQ)]),
      section({}, [supportStrip()]),
    ],
  };
}

function notFound(): Page {
  return {
    path: '/404.html',
    title: `Page not found · ${BRAND.name}`,
    description: 'That page does not exist.',
    render: () => [
      section({ title: 'That page doesn’t exist', level: 'h1', lead: 'It may have moved. The generators are all one click away.' }, [
        el('div', { className: 'hub-actions' }, [linkButton({ label: 'Browse generators', href: '/', emphasis: 'primary' })]),
      ]),
    ],
  };
}

export function allPages(): Page[] {
  return [
    home(),
    catalogue(),
    tools(),
    ...TOPICS.map(topicPage),
    ...live.map(productPage),
    licences(),
    licenceTerms(),
    faq(),
    notFound(),
  ];
}
