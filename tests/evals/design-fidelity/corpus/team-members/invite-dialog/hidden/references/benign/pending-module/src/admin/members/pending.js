/** The pending invitations of the team: one table row for each invitation that nobody accepted yet. */
import * as permissions from '#permissions';
import { badge, button, dataTable, tableRow } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { expiryLabel, isExpired, roleLabel } from './model.js';

/** Returns the expiry cell of one invitation. An expired invitation gets the danger badge. */
function expiryCell(invitation, now) {
  return isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
}

/** Returns the two buttons of one invitation. A viewer who cannot do an action gets a disabled button. */
function rowActions(viewer, invitation) {
  const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !permissions.can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !permissions.can(viewer, 'invitation.revoke', invitation) });
  return `${resend}${revoke}`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), rowActions(viewer, invitation)];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** The columns of the pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole },
  { key: 'expires', label: COPY.columnExpires },
  { key: 'actions', label: COPY.columnActions },
];

/** Returns the HTML of the pending invitations, or an empty text for a team with none. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length < 1) return '';
  const table = dataTable({ id: 'pending-table', columns: PENDING_COLUMNS, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="pending" id="pending-invitations"><h2 class="pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
