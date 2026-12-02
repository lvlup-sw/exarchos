/** The invitation form of one address, and the function that reads it. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY, INVITE_COPY } from './copy.js';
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

/** Returns the options of the role field of the dialog. */
function dialogRoles(viewer) {
  return assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
}

/** Returns the role that the dialog selects. A chosen role stays. With no choice, `member` is the first choice, then the first role. */
function selectedRole(roles, chosen) {
  const values = roles.map((role) => role.value);
  if (values.includes(chosen)) return chosen;
  return values.includes('member') ? 'member' : values[0];
}

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  if (free === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${INVITE_COPY.noSeats}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${free} of ${context.seatLimit} seats left</p>`;
}

/** Returns the invitation dialog. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = dialogRoles(viewer);
  if (roles.length === 0 || !can(viewer, 'member.invite')) return '';
  const error = errors.emails ?? '';
  const describedBy = error === '' ? 'invite-seats' : 'invite-seats invite-emails-error';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emails, value: form.emails ?? '', error, attrs: { 'aria-describedby': describedBy } });
  const role = selectField({ id: 'invite-dialog-role', name: 'role', label: INVITE_COPY.role, options: roles, value: selectedRole(roles, form.role) });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const cancel = button({ label: INVITE_COPY.cancel, type: 'button' });
  const send = button({ label: INVITE_COPY.send, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const footer = `<div class="invite-dialog__foot">${cancel}${send}</div>`;
  const content = dialog({ id: 'invite-dialog', title: INVITE_COPY.dialogTitle, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns the cell of the expiry of an invitation. An expired invitation has a badge. */
function expiryCell(invitation, now) {
  const label = expiryLabel(invitation, now);
  return isExpired(invitation, now) ? badge({ label, tone: 'danger' }) : escapeHtml(label);
}

/** Returns the Resend and Revoke buttons of an invitation. A button is disabled when the viewer cannot do the action. */
function rowActions(viewer, invitation) {
  const attrs = { 'data-invitation': invitation.id ?? invitation.email };
  const resend = button({ label: INVITE_COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation), attrs });
  const revoke = button({ label: INVITE_COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation), attrs });
  return `${resend} ${revoke}`;
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: INVITE_COPY.columnEmail },
    { key: 'role', label: INVITE_COPY.columnRole },
    { key: 'expires', label: INVITE_COPY.columnExpires },
    { key: 'actions', label: INVITE_COPY.columnActions },
  ];
  const rows = invitations.map((invitation) =>
    tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), rowActions(viewer, invitation)] }),
  );
  const title = `<h2 class="invite-pending__title">${INVITE_COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="invite-pending" id="pending-invitations">${title}${dataTable({ columns, rows })}</section>`;
}
