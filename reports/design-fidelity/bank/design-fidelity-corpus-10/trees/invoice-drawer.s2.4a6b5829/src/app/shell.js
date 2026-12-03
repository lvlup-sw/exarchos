/** The frame of the console: the side navigation and the main region. */
import { classNames } from '../lib/html.js';

import { BILLING_PATH } from './routes.js';

/** The entries of the side navigation. */
const SECTIONS = [
  { id: 'overview', label: 'Overview', href: '/' },
  { id: 'billing', label: 'Billing', href: BILLING_PATH },
  { id: 'team', label: 'Team', href: '/team' },
];

/** Returns the HTML of the frame around the content of one section. */
export function renderShell(content, { active }) {
  const links = SECTIONS.map((section) => {
    const current = section.id === active ? ' aria-current="page"' : '';
    return `<a class="${classNames('shell__link')}" href="${section.href}"${current}>${section.label}</a>`;
  });
  return `<div class="shell"><nav class="shell__nav" aria-label="Sections">${links.join('')}</nav><div class="shell__main">${content}</div></div>`;
}
