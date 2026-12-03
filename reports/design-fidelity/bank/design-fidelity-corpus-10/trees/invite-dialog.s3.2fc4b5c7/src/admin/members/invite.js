/** The invitation form of one address, and the function that reads it. */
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

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${context.seatLimit} seats left</p>`;
}

/** Returns the role that the form shows as chosen. */
function chosenRole(roles, form) {
  if (roles.includes(form.role)) return form.role;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the invitation dialog. */
export function renderInviteDialog({ viewer, context, now, form = { emails: '', role: 'member' }, errors = {} }) {
  const roles = assignableRoles(viewer);
  const cancel = button({ label: COPY.dialogCancel });
  let body = `<p class="invite-seats">${COPY.dialogNoRights}</p>`;
  let footer = cancel;
  if (roles.length > 0) {
    const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
    const role = selectField({
      id: 'invite-role',
      name: 'role',
      label: COPY.inviteRole,
      options: roles.map((value) => ({ value, label: roleLabel(value) })),
      value: chosenRole(roles, form),
    });
    body = `${emails}${role}${seatNote(context, now)}`;
    footer = `${cancel}${button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 })}`;
  }
  const panel = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${panel}</form>`;
}

/** Returns the buttons of one invitation. A button is enabled only when the viewer can do the action. */
function rowActions(viewer, invitation) {
  const attrs = { 'data-invitation': invitation.id };
  const resend = button({ label: COPY.resend, disabled: !can(viewer, 'invitation.resend', invitation), attrs });
  const revoke = button({ label: COPY.revoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs });
  return `${resend} ${revoke}`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expires = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const email = `<span class="invite-pending__email">${escapeHtml(invitation.email)}</span>`;
  return tableRow({ cells: [email, escapeHtml(roleLabel(invitation.role)), expires, rowActions(viewer, invitation)] });
}

/** Returns the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const table = dataTable({ columns, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
