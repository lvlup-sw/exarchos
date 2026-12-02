/** The invitation dialog, the pending invitations, and the invitation form of one address with the function that reads it. */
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
  if (left === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${COPY.seatsNone}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${escapeHtml(COPY.seatsLeft(left, limit))}</p>`;
}

/** Returns the form of the dialog: the address field, the role field and the seat note. */
function dialogForm(viewer, form, error, left, limit) {
  const described = error === '' ? {} : { 'aria-describedby': 'invite-emails-error' };
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error, attrs: described });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: form.role ?? 'member' });
  return `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}${seatNote(left, limit)}</form>`;
}

/** Returns the invitation dialog. A team with no free seat gets a disabled send button. The send button is in the foot and submits the form by its id. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const left = seatsLeft(context, now);
  const body = dialogForm(viewer, form ?? {}, errors?.emails ?? '', left, context.seatLimit);
  const cancel = button({ label: COPY.dialogCancel, name: 'cancel' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}

/** Returns the two buttons of one invitation. A button is disabled when the viewer is not allowed to do its action. */
function pendingActions(viewer, invitation) {
  const resend = button({ label: COPY.pendingResend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation), attrs: { 'aria-label': COPY.pendingResendFor(invitation.email) } });
  const revoke = button({ label: COPY.pendingRevoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { 'aria-label': COPY.pendingRevokeFor(invitation.email) } });
  return `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
}

/** Returns the row of one invitation. An expired invitation shows its expiry as a badge, and each other invitation shows it as text. */
function pendingRow(viewer, invitation, now) {
  const label = escapeHtml(expiryLabel(invitation, now));
  const expires = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : label;
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expires, pendingActions(viewer, invitation)];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of the pending invitations, in the order of the input. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const title = `<h2 class="pending-invitations__title" id="pending-invitations-title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  const rows = invitations.map((invitation) => pendingRow(viewer, invitation, now));
  const table = dataTable({ id: 'pending-invitations-table', columns: PENDING_COLUMNS, rows });
  return `<section class="pending-invitations" id="pending-invitations" aria-labelledby="pending-invitations-title">${title}${table}</section>`;
}
