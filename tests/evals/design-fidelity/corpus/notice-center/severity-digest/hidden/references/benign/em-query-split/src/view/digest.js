/** The severity digest of the notice center. The inbox layer gives the notices, and the modules beside this one group them and write each age. */
import { openNotices } from '../inbox/notices.js';

import { ageLine } from './age.js';
import { countLabel, groupBySeverity } from './groups.js';

export { countLabel, groupBySeverity } from './groups.js';

/** Returns the name of a level, as the panel shows it. */
function levelName(severity) {
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

/** Returns the HTML of the card of one group at the time `now`. A group with no notice has no age line. */
function card(group, now) {
  const [newest] = group.notices;
  const parts = [
    `<span class="digest__level">${levelName(group.severity)}</span>`,
    `<span class="digest__count">${countLabel(group.notices.length)}</span>`,
    newest === undefined ? '' : ageLine(newest, now),
  ];
  return `<li class="digest__card" data-severity="${group.severity}">${parts.join('')}</li>`;
}

/** Returns the HTML of the digest panel at the time `now`, with the open notices of the inbox layer. */
export function renderDigest(now) {
  const cards = groupBySeverity(openNotices()).map((group) => card(group, now));
  return `<section class="digest"><h2 class="digest__title">Open notices</h2><ul class="digest__cards">${cards.join('')}</ul></section>`;
}
