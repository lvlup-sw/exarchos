/** The invitation dialog, the pending invitations, the invitation form of one address and the function that reads that form. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow } from '#ui-kit';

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

/** Returns the seat note of the dialog. A team with no free seat gets the full mark. */
function seatNote(left, limit) {
  const text = left === 0 ? COPY.noSeats : `${left} of ${limit} ${COPY.seatsLeft}`;
  return `<p class="invite__seats" id="invite-seats"${left === 0 ? ' data-full="true"' : ''}>${escapeHtml(text)}</p>`;
}

/** Returns the two fields of the dialog with what the person typed. */
function dialogFields(viewer, form, errors) {
  const error = errors.emails ?? '';
  const message = error === '' ? '' : `<p class="kit-field__error" id="invite-emails-error" role="alert">${escapeHtml(error)}</p>`;
  const control = `<textarea class="kit-field__control" rows="3" id="invite-emails" name="emails"${error === '' ? '' : ' aria-invalid="true"'}>${escapeHtml(form.emails ?? '')}</textarea>`;
  const emails = `<div class="kit-field" data-kit="field" data-field="emails"><label class="kit-field__label" for="invite-emails">${COPY.dialogEmails}</label>${control}${message}</div>`;
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  return `${emails}${selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.inviteRole, value: form.role ?? 'member', options })}`;
}

/** Returns the HTML of the invitation dialog. A state with no form and no errors is the empty dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const left = seatsLeft(context, now);
  const body = `<form class="invite__form" id="invite-form" method="post" action="/admin/members/invite">${dialogFields(viewer, form, errors)}${seatNote(left, context.seatLimit)}</form>`;
  const cancel = button({ label: COPY.cancel, name: 'intent', value: 'cancel', attrs: { form: 'invite-form' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', name: 'intent', value: 'send', disabled: left === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}

/** Returns the expiry cell of one invitation. An expired invitation gets the danger badge. */
function expiryCell(invitation, now) {
  return isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
}

/** Returns the two buttons of one invitation. A viewer who cannot do an action gets a disabled button. */
function rowActions(viewer, invitation) {
  const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `${resend}${revoke}`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), rowActions(viewer, invitation)];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** The columns of the pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole },
  { key: 'expires', label: COPY.columnExpires },
  { key: 'actions', label: COPY.columnActions },
];

/** Returns the HTML of the pending invitations, or an empty text for a team with none. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const table = dataTable({ id: 'pending-table', columns: PENDING_COLUMNS, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="pending" id="pending-invitations"><h2 class="pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
