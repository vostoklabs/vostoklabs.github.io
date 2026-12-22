// Questions and answers, grouped. The licences page shows the licence group; /faq/ shows all.

import { BRAND } from '@vostok/brand';
import { fmtPrice, live, webApps } from './content';

export interface FaqGroup {
  id: string;
  title: string;
  items: [question: string, answer: string][];
}

const l = BRAND.pricing.lifetime;
const stats = (BRAND as unknown as { stats?: { generators: number; makerworldModels: string } }).stats
  ?? { generators: webApps.length, makerworldModels: '107' };

function formatLifetimeNames(): string {
  const names = live.filter((g) => g.lifetimeLicence).map((g) => g.name);
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

export const FAQ: FaqGroup[] = [
  {
    id: 'licences',
    title: 'Licences',
    items: [
      ['Do I need a licence to print for myself?', 'No. Printing for yourself, friends and family is free, with every feature.'],
      [
        'What does a licence let me do?',
        `A commercial membership lets you sell physical prints from all ${stats.generators} web generators and across the ${stats.makerworldModels}+ MakerWorld model catalogue — official studio listing photos and descriptions included — while your membership is active. A lifetime licence (${fmtPrice(l.one)} once) lets you sell physical prints and the digital 3MF or SVG files you generate and export from one chosen generator forever, with official studio photos and an offline single-file HTML generator copy included.`,
      ],
      [
        'Which generators have a lifetime licence?',
        `${formatLifetimeNames()} — each sold individually on Buy Me a Coffee as a one-time ${fmtPrice(l.one)} licence.`,
      ],
      ['Where do I join the membership?', 'On MakerWorld or on Buy Me a Coffee.'],
      ['Is there a watermark?', 'No. Nothing is printed on your model. Every exported file carries an invisible provenance mark; it never shows on a print and never limits what you can do.'],
    ],
  },
  {
    id: 'using',
    title: 'Using the generators',
    items: [
      ['Do I need an account?', 'Not for the web apps: there is nothing to sign up for. MakerWorld listings use your MakerWorld account.'],
      ['Where are my files made?', 'On your own computer. The web apps build the model in your browser, and nothing you upload leaves it.'],
      ['What is the difference between a web app and a MakerWorld listing?', 'A web app runs here, with a live 3D preview and more options. A MakerWorld listing is customised in MakerWorld’s Parametric Model Maker and printed from there. Some generators are both.'],
      ['Which file do I get?', '3D print generators export a 3MF that opens in Bambu Studio. Laser tools export an SVG cut file in millimetres.'],
    ],
  },
];
