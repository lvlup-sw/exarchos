/** The billing screen. It shows the seats of the plan and how many are in use. */
import { badge, button } from '#ui-kit';

import { COPY } from './copy.js';

/** Returns how many seats are in use: one for each member and one for each invitation. */
export function seatsInUse({ members, invitations }) {
  return members.length + invitations.length;
}

/** Returns the HTML of the billing screen. Only an owner gets the button for more seats. */
export function renderBillingPage({ viewer, seatLimit, members, invitations }) {
  const used = seatsInUse({ members, invitations });
  const state = used >= seatLimit ? badge({ label: COPY.full, tone: 'warning' }) : badge({ label: COPY.open, tone: 'success' });
  const action = viewer.role === 'owner' ? button({ label: COPY.addSeats, kind: 'primary', name: 'add-seats' }) : '';
  return `<section class="billing"><h1 class="billing__title">${COPY.title}</h1><p class="billing__seats">${used} / ${seatLimit} ${COPY.seats} ${state}</p>${action}</section>`;
}
