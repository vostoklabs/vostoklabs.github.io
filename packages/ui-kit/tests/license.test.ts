/*
  The window and the corner reminder after a download, in the stand-in document. A lifetime
  licence is offered only by a generator that sells one (it passes `lifetimeHref`); every other
  generator offers the membership alone.

    pnpm --filter @vostok/ui-kit test
*/
import './support/install-mini-dom';
import { miniDocument, type MiniElement } from './support/mini-dom';
globalThis.requestAnimationFrame ??= (() => 0) as typeof requestAnimationFrame;
import { licenseReminderToast, openCommercialModal, openLicenseModal } from '../src/components/license';

let pass = 0;
const fails: string[] = [];
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) pass++;
  else fails.push(name);
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
};

const HREF = 'https://example.test/lifetime';
const body = miniDocument.body as MiniElement;
const says = (selector: string) => body.querySelectorAll(selector).map((n) => n.textContent).join(' | ');
const links = () => body.querySelectorAll('.vl-license-card a').map((a) => a.getAttribute('href'));

{
  const w = openLicenseModal();
  check('no lifetime licence sold: the window offers the membership alone',
    body.querySelectorAll('.vl-license-tier').length === 1 && says('.vl-license-tier').includes('All-catalog membership'), says('.vl-license-tier'));
  check('…says nothing about a lifetime licence', !/lifetime/i.test(says('.vl-license-card')), says('.vl-license-card'));
  check('…and links to no lifetime page', !links().some((h) => /lifetime/i.test(h ?? '')), links().join(' '));
  w.close();
}
{
  const w = openLicenseModal({ lifetimeHref: HREF });
  check('a lifetime licence sold: both offers, side by side', body.querySelectorAll('.vl-license-tier').length === 2);
  check('…and its button opens the checkout it was given', links().includes(HREF), links().join(' '));
  w.close();
}
{
  const w = openCommercialModal();
  check('opened from the top bar, the same rule holds', !/lifetime/i.test(says('.vl-license-card')));
  w.close();
}
{
  licenseReminderToast();
  check('the reminder shows the membership price alone', /all-catalog/.test(says('.vl-license-toast-prices')) && !/lifetime/i.test(says('.vl-license-toast-prices')), says('.vl-license-toast-prices'));
  licenseReminderToast({ lifetimeHref: HREF });
  check('a reminder already up follows the newest download', /lifetime/i.test(says('.vl-license-toast-prices')), says('.vl-license-toast-prices'));
  check('…and there is still only one', body.querySelectorAll('.vl-license-toast').length === 1);
}

console.log(`\n${pass} passed, ${fails.length} failed`);
// The reminder's 60 s timer would hold the process open.
process.exit(fails.length ? 1 : 0);
