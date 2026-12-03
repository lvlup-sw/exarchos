/** The invitation form of one address, the invitation dialog of several addresses and the list of pending invitations. */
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

/** Returns the seat note of the dialog. With no free seat it reads `No seats left` in the error colour. */
function seatNote(free, limit) {
  const full = free === 0;
  const text = full ? COPY.seatsNone : `${free} of ${limit} seats left`;
  return `<p class="invite-dialog__seats${full ? ' invite-dialog__seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/**
 * Returns the invitation dialog of several addresses. After a refused form, the fields keep the text and the role,
 * and the error shows below the address field. With no free seat, the send button is disabled.
 */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const free = seatsLeft(context, now);
  const role = form.role ?? 'member';
  const options = assignableRoles(viewer).map((value) => ({ value, label: roleLabel(value) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error: errors.emails ?? '' });
  const roles = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: role });
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 });
  const body = `${emails}${roles}${seatNote(free, context.seatLimit)}`;
  const content = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns the expiry cell of an invitation. An expired invitation shows the red badge, and each other one shows plain text. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.pendingExpired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the two buttons of an invitation. Each button is enabled only when the viewer can do its action. */
function actionsCell(viewer, invitation) {
  const attrs = { 'data-invitation-id': invitation.id };
  const resend = button({ label: COPY.pendingResend, kind: 'secondary', disabled: !can(viewer, 'invitation.resend', invitation), attrs: { ...attrs, 'data-action': 'resend' } });
  const revoke = button({ label: COPY.pendingRevoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { ...attrs, 'data-action': 'revoke' } });
  return `<span class="pending-invitations__actions">${resend}${revoke}</span>`;
}

/** The columns of the table of pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.pendingEmail },
  { key: 'role', label: COPY.pendingRole },
  { key: 'expires', label: COPY.pendingExpires },
  { key: 'actions', label: COPY.pendingActions },
];

/** Returns the list of pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) =>
    tableRow({
      cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionsCell(viewer, invitation)],
      attrs: { 'data-invitation-id': invitation.id },
    }),
  );
  const heading = `<h2 class="pending-invitations__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${dataTable({ columns: PENDING_COLUMNS, rows })}</section>`;
}
