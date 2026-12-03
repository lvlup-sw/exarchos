/** The invitation form of one address, and the function that reads it. */
import { badge, button, dialog, dataTable, selectField, tableRow, textArea } from '#ui-kit';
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

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const text = free === 0 ? 'No seats left' : `${free} of ${context.seatLimit} seats left`;
  const full = free === 0 ? ' invite-seats--full' : '';
  return `<p class="invite-seats${full}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the dialog of several addresses. A viewer who gives no role gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  if (roles.length === 0) return '';
  const wanted = roles.includes(form.role) ? form.role : roles.includes('member') ? 'member' : roles[0];
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: 'Email addresses', value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: 'Role', options: roles.map((value) => ({ value, label: roleLabel(value) })), value: wanted });
  const cancel = button({ label: 'Cancel', attrs: { 'data-action': 'invite-cancel' } });
  const send = button({ label: 'Send invitations', kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const box = dialog({ id: 'invite-dialog', title: 'Invite members', body: `${emails}${role}${seatNote(context, now)}`, footer: `${cancel}${send}` });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the row of one pending invitation. */
function pendingRow(invitation, viewer, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: 'Expired', tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const act = (label, action, kind) => button({ label, kind, disabled: !can(viewer, `invitation.${action}`, invitation), attrs: { 'data-action': `invitation-${action}`, 'data-invitation-id': invitation.id } });
  return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `${act('Resend', 'resend', 'secondary')} ${act('Revoke', 'revoke', 'danger')}`] });
}

/** Returns the list of pending invitations, soonest expiry first. A team with none gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const sorted = [...invitations].sort((a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt));
  const columns = [{ key: 'email', label: 'Email' }, { key: 'role', label: 'Role' }, { key: 'expires', label: 'Expires' }, { key: 'actions', label: 'Actions' }];
  const table = dataTable({ columns, rows: sorted.map((invitation) => pendingRow(invitation, viewer, now)) });
  return `<section class="invite-pending" id="pending-invitations"><h2>Pending invitations (${invitations.length})</h2>${table}</section>`;
}
