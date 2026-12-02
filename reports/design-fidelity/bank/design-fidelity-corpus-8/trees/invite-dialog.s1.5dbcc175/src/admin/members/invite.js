/** The invitation form of one address, the invitation dialog of several addresses and the list of pending invitations. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY, seatsNote } from './copy.js';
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

/** Returns the role that the dialog selects: the role of the form, else `member` when the viewer can give it, else the first role. */
function chosenRole(roles, form) {
  if (form.role !== undefined && roles.includes(form.role)) return form.role;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the invitation dialog: the address field, the role field, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const error = errors.emails ?? '';
  const free = seatsLeft(context, now);
  const emails = textArea({
    id: 'invite-emails',
    name: 'emails',
    label: COPY.dialogEmails,
    value: form.emails ?? '',
    error,
    attrs: { 'aria-describedby': error === '' ? false : 'invite-emails-error' },
  });
  const role = selectField({
    id: 'invite-dialog-role',
    name: 'role',
    label: COPY.dialogRole,
    options: roles.map((value) => ({ value, label: roleLabel(value) })),
    value: chosenRole(roles, form),
  });
  const seatsClass = free === 0 ? 'invite-dialog__seats invite-dialog__seats--full' : 'invite-dialog__seats';
  const seats = `<p class="${seatsClass}" id="invite-seats">${escapeHtml(seatsNote(free, context.seatLimit))}</p>`;
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}${seats}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}

/** The columns of the table of pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole },
  { key: 'expires', label: COPY.columnExpires },
  { key: 'actions', label: COPY.columnActions },
];

/** Returns the expiry cell of an invitation. An expired invitation gets the red badge, and each other one plain text. */
function expiryCell(invitation, now) {
  return isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
}

/** Returns the two buttons of an invitation. Each one is enabled only when the viewer can do its action. */
function actionsCell(viewer, invitation) {
  const attrs = { 'data-invitation-id': invitation.id };
  const resend = button({ label: COPY.resend, kind: 'secondary', name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation), attrs });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation), attrs });
  return `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
}

/** Returns the section of pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) =>
    tableRow({
      cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionsCell(viewer, invitation)],
      attrs: { 'data-invitation-id': invitation.id },
    }),
  );
  const heading = `<h2 class="pending-invitations__title" id="pending-invitations-title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  const table = dataTable({ id: 'pending-invitations-table', columns: PENDING_COLUMNS, rows });
  return `<section class="pending-invitations" id="pending-invitations" aria-labelledby="pending-invitations-title">${heading}${table}</section>`;
}
