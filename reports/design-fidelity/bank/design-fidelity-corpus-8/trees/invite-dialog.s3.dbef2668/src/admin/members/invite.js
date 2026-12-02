/**
 * The invitation dialog, the pending invitations and the invitation form of one address.
 * The dialog and the pending invitations come from the parts of the component kit.
 * The onboarding screen keeps the form of one address and the function that reads it.
 */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { expiryLabel, isEmail, isExpired, normalizeEmail, roleLabel, seatsLeft } from './model.js';

/** The columns of the table of the pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.pendingEmail },
  { key: 'role', label: COPY.pendingRole },
  { key: 'expires', label: COPY.pendingExpires },
  { key: 'actions', label: COPY.pendingActions },
];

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

/** Returns the seat note of the dialog. A team with no free seat gets the note in the error colour. */
function seatNote(left, limit) {
  if (left === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${escapeHtml(COPY.seatsNone)}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${escapeHtml(COPY.seatsLeft(left, limit))}</p>`;
}

/** Returns the address field of the dialog. A field with an error points to its error text. */
function emailsField(value, error) {
  const attrs = error === '' ? {} : { 'aria-describedby': 'invite-emails-error' };
  return textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value, error, attrs });
}

/** Returns the role field of the dialog with the roles that the viewer can give. */
function roleField(viewer, value) {
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  return selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value });
}

/** Returns the foot of the dialog. The send button belongs to the form of the dialog and is disabled for a team with no free seat. */
function dialogFooter(left) {
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', name: 'cancel' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0, attrs: { form: 'invite-form' } });
  return `${cancel}${send}`;
}

/** Returns the invitation dialog for several addresses. A refused form keeps its text, its role and shows its one error. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const left = seatsLeft(context, now);
  const fields = `${emailsField(form.emails ?? '', errors.emails ?? '')}${roleField(viewer, form.role ?? 'member')}${seatNote(left, context.seatLimit)}`;
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${fields}</form>`;
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: dialogFooter(left) });
}

/** Returns the expiry cell of one invitation. An expired invitation shows the red badge, and each other invitation shows plain text. */
function expiryCell(invitation, now) {
  const label = expiryLabel(invitation, now);
  return isExpired(invitation, now) ? badge({ label, tone: 'danger' }) : escapeHtml(label);
}

/** Returns the two buttons of one invitation. A button is enabled only when the permission rules allow its action. */
function actionsCell(viewer, invitation) {
  const resend = button({ label: COPY.pendingResend, kind: 'secondary', name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.pendingRevoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
}

/** Returns the table row of one invitation. */
function pendingRow(viewer, invitation, now) {
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionsCell(viewer, invitation)];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of the pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const heading = `<h2 class="pending-invitations__title" id="pending-invitations-title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  const table = dataTable({ id: 'pending-invitations-table', columns: PENDING_COLUMNS, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="pending-invitations" id="pending-invitations" aria-labelledby="pending-invitations-title">${heading}${table}</section>`;
}
