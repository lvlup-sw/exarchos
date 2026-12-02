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

/** Returns the role that the dialog selects. A submitted role stays, then `member`, then the first role that the viewer can give. */
function selectedRole(roles, submitted) {
  if (roles.includes(submitted)) return submitted;
  if (roles.includes('member')) return 'member';
  return roles[0] ?? '';
}

/** Returns the seat note of the dialog. With no free seat it shows the error colour. */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${COPY.seatsNone}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${escapeHtml(`${free} of ${limit} seats left`)}</p>`;
}

/** Returns the invitation dialog of several addresses. A viewer who cannot invite gets an empty text. A refused form keeps its text, its role and its error. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  if (!can(viewer, 'member.invite')) return '';
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form.role) });
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}</form>${seatNote(free, context.seatLimit)}`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}

/** Returns the expiry cell of one invitation. An expired invitation shows the red badge, and each other invitation shows plain text. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.expired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the two action buttons of one invitation. A button is enabled only when the permissions allow its action. */
function actionCell(viewer, invitation) {
  const attrs = (action) => ({ 'data-action': action, 'data-invitation-id': invitation.id });
  const resend = button({ label: COPY.resend, kind: 'secondary', disabled: !can(viewer, 'invitation.resend', invitation), attrs: attrs('resend') });
  const revoke = button({ label: COPY.revoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: attrs('revoke') });
  return `<span class="pending-invitations__actions">${resend}${revoke}</span>`;
}

/** The columns of the table of pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole },
  { key: 'expires', label: COPY.columnExpires },
  { key: 'actions', label: COPY.columnActions },
];

/** Returns the section of pending invitations in the order of the store. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) => tableRow({
    cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionCell(viewer, invitation)],
    attrs: { 'data-invitation-id': invitation.id },
  }));
  const table = dataTable({ id: 'pending-invitations-table', columns: PENDING_COLUMNS, rows });
  const heading = `<h2 class="pending-invitations__title">${escapeHtml(`${COPY.pendingTitle} (${invitations.length})`)}</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${table}</section>`;
}
