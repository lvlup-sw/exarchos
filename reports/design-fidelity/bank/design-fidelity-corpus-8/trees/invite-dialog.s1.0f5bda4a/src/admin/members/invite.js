/** The invitation dialog, the pending invitations, and the invitation form of one address with the function that reads it. */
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

/** The columns of the table of the pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole },
  { key: 'expires', label: COPY.columnExpires },
  { key: 'actions', label: COPY.columnActions },
];

/** Returns the seat note of the dialog. A team with no free seat gets the note in the error colour. */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${escapeHtml(COPY.seatsNone)}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${escapeHtml(COPY.seatsFree(free, limit))}</p>`;
}

/** Returns the address field of the dialog. A field with an error names its error text for a screen reader. */
function emailsField(value, error) {
  const attrs = { 'aria-describedby': error === '' ? false : 'invite-emails-error' };
  return textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value, rows: 3, error, attrs });
}

/** Returns the role field of the dialog with the roles that the viewer can give. */
function roleField(viewer, value) {
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  return selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value });
}

/** Returns the invitation dialog. The form is in the body, and the button in the foot sends it. A team with no free seat cannot send. */
export function renderInviteDialog({ viewer, context, now, form, errors }) {
  const free = seatsLeft(context, now);
  const fields = `${emailsField(form?.emails ?? '', errors?.emails ?? '')}${roleField(viewer, form?.role ?? 'member')}${seatNote(free, context.seatLimit)}`;
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${fields}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', name: 'cancel' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}

/** Returns the two buttons of one invitation. A button is enabled only when the viewer can do its action. */
function invitationActions(viewer, invitation) {
  const resend = button({ label: COPY.resend, kind: 'secondary', name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `${resend}${revoke}`;
}

/** Returns the row of one invitation. An expired invitation shows the badge, and each other invitation shows its expiry as text. */
function invitationRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, invitationActions(viewer, invitation)];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of the pending invitations, with the expired invitations in it. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const heading = `<h2 class="pending-invitations__title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  const rows = invitations.map((invitation) => invitationRow(viewer, invitation, now));
  const table = dataTable({ id: 'pending-invitations-table', columns: PENDING_COLUMNS, rows });
  return `<section class="pending-invitations" id="pending-invitations">${heading}${table}</section>`;
}
