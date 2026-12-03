/** The invitation form of one address, and the function that reads it. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { chooseRole, expiryLabel, isEmail, isExpired, normalizeEmail, roleLabel, seatsLeft, sortInvitations } from './model.js';

/** Returns the role options of the form. The role `member` is the first choice when the viewer can give it. */
function roleOptions(viewer) {
  return assignableRoles(viewer)
    .map((role) => `<option value="${role}"${role === 'member' ? ' selected' : ''}>${escapeHtml(roleLabel(role))}</option>`)
    .join('');
}

/** Returns the invitation form of one address. The onboarding screen shows it. */
export function renderInviteForm({ viewer, error = '' }) {
  const message = error === '' ? '' : `<p class="invite-inline__error" role="alert">${escapeHtml(error)}</p>`;
  const email = `<label for="invite-email">${COPY.inviteEmail}</label><input id="invite-email" name="email" type="email">`;
  const role = `<label for="invite-role">${COPY.inviteRole}</label><select id="invite-role" name="role">${roleOptions(viewer)}</select>`;
  return `<form class="invite-inline" id="invite-form" method="post" action="/admin/members/invite">${email}${role}<button type="submit">${COPY.inviteSend}</button>${message}</form>`;
}

/** Reads the form of one address. A valid form gives the invitation, and each other form gives an error text. */
export function submitInvite(form, context) {
  const email = normalizeEmail(form.email ?? '');
  if (!isEmail(email)) return { ok: false, error: COPY.inviteInvalid };
  return { ok: true, invitation: { email, role: form.role ?? 'member', sentAt: context.now } };
}

/** Returns the seat note. It is red when no seat is free. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const text = free === 0 ? COPY.noSeats : `${free} of ${context.seatLimit} seats left`;
  return `<p class="invite-seats${free === 0 ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  if (!can(viewer, 'member.invite')) return '';
  const roles = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options: roles, value: chooseRole(form.role, viewer) });
  const full = seatsLeft(context, now) === 0;
  const footer = `${button({ label: COPY.dialogCancel })}${button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: full })}`;
  const body = `${emails}${role}${seatNote(context, now)}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one button of a row in its own form. */
function rowAction(viewer, invitation, action, label, kind) {
  const allowed = can(viewer, `invitation.${action}`, invitation);
  const control = button({ label, kind, type: 'submit', disabled: !allowed });
  const url = `/admin/members/invitations/${encodeURIComponent(invitation.id)}/${action}`;
  return `<form class="invite-row-action" method="post" action="${escapeHtml(url)}">${control}</form>`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: expiryLabel(invitation, now), tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const actions = `${rowAction(viewer, invitation, 'resend', COPY.resend, 'secondary')}${rowAction(viewer, invitation, 'revoke', COPY.revoke, 'danger')}`;
  return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions], attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the list of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const table = dataTable({ id: 'pending-table', columns, rows: sortInvitations(invitations, now).map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="pending-invitations" id="pending-invitations"><h2 class="pending-invitations__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
