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

/** Returns the seat note: the free seats, or the text for no free seat. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${COPY.seatsNone}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${context.seatLimit} seats left</p>`;
}

/** Returns the body of the dialog: the address field, the role field and the seat note. */
function dialogBody({ viewer, context, now, form, errors }) {
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: form.role ?? 'member' });
  return `${emails}${role}${seatNote(context, now)}`;
}

/** Returns the invitation dialog for several addresses. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const full = seatsLeft(context, now) === 0;
  const cancel = button({ label: COPY.dialogCancel });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: full });
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body: dialogBody({ viewer, context, now, form, errors }), footer: `${cancel}${send}` });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `${resend} ${revoke}`] });
}

/** Returns the list of pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const table = dataTable({ id: 'pending-invitations-table', columns, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
