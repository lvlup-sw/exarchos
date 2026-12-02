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

/** Returns the seat note. It reads the number of free seats and the seat limit. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const text = free === 0 ? COPY.noSeats : `${free} of ${context.seatLimit} seats left`;
  return `<p class="invite-seats${free === 0 ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog with the field of addresses, the role field and the seat note. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.dialogRole, options, value: form.role ?? 'member' });
  const cancel = button({ label: COPY.dialogCancel });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the cell of the expiry. An expired invitation shows a badge. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.expired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the Resend and Revoke buttons of an invitation. */
function actionCell(viewer, invitation) {
  const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `<span class="pending-actions">${resend}${revoke}</span>`;
}

/** Returns the section of the pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => tableRow({
    cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionCell(viewer, invitation)],
    attrs: { 'data-invitation-id': invitation.id },
  }));
  const heading = `<h2 class="pending__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="pending" id="pending-invitations">${heading}${dataTable({ columns, rows })}</section>`;
}
