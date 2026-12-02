/** The invitation form of one address, the invitation dialog of several addresses, and the list of pending invitations. */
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

/** Returns the role options of the dialog, as the select field of the kit reads them. */
function roleChoices(viewer) {
  return assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
}

/** Returns the selected role of the dialog: the role of the form, else `member` when the viewer can give it, else the first role. */
function selectedRole(choices, form) {
  const values = choices.map((choice) => choice.value);
  if (form?.role !== undefined && values.includes(form.role)) return form.role;
  if (values.includes('member')) return 'member';
  return values[0] ?? '';
}

/** Returns the seat note of the dialog. With no free seat it reads "No seats left". */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${COPY.seatsNone}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${escapeHtml(limit)} seats left</p>`;
}

/** Returns the invitation dialog: the address field, the role field, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const choices = roleChoices(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form?.emails ?? '', rows: 3, error: errors?.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options: choices, value: selectedRole(choices, form) });
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}${seatNote(free, context.seatLimit)}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}

/** Returns the expiry cell of an invitation. An expired invitation shows the danger badge, and each other one shows plain text. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.pendingExpired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the Resend and Revoke buttons of an invitation. The permissions package decides if each one is enabled. */
function actionCell(viewer, invitation) {
  const target = { 'data-invitation': invitation.id };
  const resend = button({ label: COPY.pendingResend, kind: 'secondary', disabled: !can(viewer, 'invitation.resend', invitation), attrs: { ...target, 'data-action': 'resend' } });
  const revoke = button({ label: COPY.pendingRevoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { ...target, 'data-action': 'revoke' } });
  return `<span class="pending-invitations__actions">${resend}${revoke}</span>`;
}

/** Returns the section of the pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) =>
    tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionCell(viewer, invitation)] }),
  );
  const heading = `<h2 class="pending-invitations__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${dataTable({ columns, rows })}</section>`;
}
