/** The invitation form of one address, and the function that reads it. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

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

/** Returns the seat note. With no free seat it has the modifier for the error colour. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const text = free === 0 ? COPY.seatsNone : `${free} of ${context.seatLimit} seats left`;
  const modifier = free === 0 ? ' invite-dialog__seats--full' : '';
  return `<p class="invite-dialog__seats${modifier}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog for several addresses. It holds the form of the server. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: form.role ?? 'member' });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const cancel = button({ label: COPY.dialogCancel, type: 'button' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the buttons of one invitation. The permissions of the viewer decide if they are enabled. */
function invitationActions(viewer, invitation) {
  const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `${resend} ${revoke}`;
}

/** Returns the expiry of an invitation. An expired invitation has a badge. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.expired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the list of pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => tableRow({
    cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), invitationActions(viewer, invitation)],
  }));
  const table = dataTable({ id: 'pending-table', columns, rows });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
