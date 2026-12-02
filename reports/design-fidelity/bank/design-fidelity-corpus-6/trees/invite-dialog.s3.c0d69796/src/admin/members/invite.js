/** The invitation form of one address, and the function that reads it. */
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';
import { assignableRoles, can } from '#permissions';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { expiryLabel, isEmail, isExpired, normalizeEmail, roleLabel, seatsLeft } from './model.js';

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

/** Returns the seat note of the dialog. With no free seat it reads as an error. */
function seatNote(context, now) {
  const left = seatsLeft(context, now);
  if (left === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${left} of ${context.seatLimit} seats left</p>`;
}

/** Returns the invitation dialog with the field of addresses, the role field, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '', attrs: { autofocus: true } });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: form.role ?? 'member' });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const cancel = button({ label: COPY.dialogCancel, type: 'button' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const footer = `${cancel}${send}`;
  const content = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns the button of one row. It is enabled only when the viewer can do the action on the invitation. */
function rowButton({ viewer, invitation, action, label, kind }) {
  const attrs = { 'data-action': action, 'data-invitation-id': invitation.id };
  return button({ label, kind, disabled: !can(viewer, `invitation.${action}`, invitation), attrs });
}

/** Returns one row of the pending invitations. */
function invitationRow({ viewer, invitation, now }) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const actions = `${rowButton({ viewer, invitation, action: 'resend', label: COPY.resend, kind: 'secondary' })} ${rowButton({ viewer, invitation, action: 'revoke', label: COPY.revoke, kind: 'danger' })}`;
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of the pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const rows = invitations.map((invitation) => invitationRow({ viewer, invitation, now }));
  const table = dataTable({ id: 'pending-invitations-table', columns, rows });
  return `<section id="pending-invitations"><h2 class="pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
