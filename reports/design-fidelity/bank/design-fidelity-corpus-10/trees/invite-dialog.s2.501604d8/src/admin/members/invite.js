/** The invitation form of one address, the invitation dialog and the pending invitations. */
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';
import { assignableRoles, can } from '#permissions';

import { escapeHtml } from '../../shared/html.js';

import { COPY, INVITE_COPY } from './copy.js';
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
  const text = free === 0 ? INVITE_COPY.noSeats : `${free} of ${context.seatLimit} seats left`;
  return `<p class="invite-seats${free === 0 ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog with its form. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const error = errors.emails ?? '';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emails, value: form.emails ?? '', error });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: INVITE_COPY.role, options, value: form.role ?? 'member' });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const cancel = button({ label: INVITE_COPY.cancel, type: 'button' });
  const send = button({ label: INVITE_COPY.send, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const content = dialog({ id: 'invite-dialog', title: INVITE_COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns the row of one pending invitation. */
function invitationRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: INVITE_COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const resend = button({ label: INVITE_COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: INVITE_COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `${resend} ${revoke}`];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the list of pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: INVITE_COPY.columnEmail },
    { key: 'role', label: INVITE_COPY.columnRole },
    { key: 'expires', label: INVITE_COPY.columnExpires },
    { key: 'actions', label: INVITE_COPY.columnActions },
  ];
  const rows = invitations.map((invitation) => invitationRow(viewer, invitation, now));
  const heading = `<h2 class="invite-pending__title">${INVITE_COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="invite-pending" id="pending-invitations">${heading}${dataTable({ id: 'pending-invitations-table', columns, rows })}</section>`;
}
