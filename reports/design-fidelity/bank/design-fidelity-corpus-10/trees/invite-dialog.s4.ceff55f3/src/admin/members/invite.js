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

/** Returns the dialog that invites several people at once. */
export function renderInviteDialog({ viewer, context, now, form = { emails: '', role: 'member' }, errors = {} }) {
  const free = seatsLeft(context, now);
  const error = errors.emails ?? '';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const roles = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: form.role ?? 'member' });
  const full = free === 0;
  const note = full ? COPY.seatsNone : `${free} of ${context.seatLimit} seats left`;
  const seats = `<p class="invite-seats${full ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(note)}</p>`;
  const cancel = button({ label: COPY.dialogCancel, attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: full });
  const body = `${emails}${roles}${seats}`;
  const dlg = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form class="invite-form" id="invite-form" method="post" action="/admin/members/invite">${dlg}</form>`;
}

/** Returns the expiry cell of an invitation. An expired invitation shows a badge. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.expired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the Resend and Revoke buttons of an invitation. */
function rowActions(viewer, invitation) {
  const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `${resend} ${revoke}`;
}

/** Returns the list of the invitations that nobody accepted. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const rows = invitations.map((invitation) =>
    tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), rowActions(viewer, invitation)], attrs: { 'data-invitation-id': invitation.id } }),
  );
  const table = dataTable({ id: 'pending-invitations-table', columns, rows });
  return `<section class="pending-invitations" id="pending-invitations"><h2>${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
