/** The invitation form of one address, the invitation dialog and the list of pending invitations. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { DEFAULT_ROLE, expiryLabel, isEmail, isExpired, normalizeEmail, roleLabel, seatsLeft } from './model.js';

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

/** The address that receives the form of the invitation dialog. */
const INVITE_ACTION = '/admin/members/invite';

/** The address that receives the Resend and Revoke buttons of a pending invitation. */
const INVITATION_ACTION = '/admin/members/invitations';

/** Returns the role that the role field selects: the role of the form, else `member` when the viewer can give it, else the first role. */
function selectedRole(roles, form) {
  if (form.role !== undefined && roles.includes(form.role)) return form.role;
  return roles.includes(DEFAULT_ROLE) ? DEFAULT_ROLE : roles[0];
}

/** Returns the seat note of the dialog. With no free seat the note has the error colour. */
function seatNote(left, limit) {
  const full = left === 0;
  const text = full ? COPY.seatsNone : COPY.seatsLeft(left, limit);
  return `<p class="invite-dialog__seats${full ? ' invite-dialog__seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A viewer who cannot invite gets no dialog. With no free seat, Send invitations is disabled. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  if (!can(viewer, 'member.invite') || roles.length === 0) return '';
  const left = seatsLeft(context, now);
  const emailError = errors.emails ?? '';
  const described = emailError === '' ? 'invite-seats' : 'invite-emails-error invite-seats';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: emailError, attrs: { 'aria-describedby': described } });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form), error: errors.role ?? '' });
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="${INVITE_ACTION}">${emails}${role}${seatNote(left, context.seatLimit)}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'close' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0, attrs: { form: 'invite-form' } });
  return `<div class="invite-dialog">${dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` })}</div>`;
}

/** Returns the expiry cell of an invitation. An expired invitation shows a red badge, and each other one shows plain text. */
function expiryCell(invitation, now) {
  return isExpired(invitation, now) ? badge({ label: COPY.pendingExpired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
}

/** Returns the Resend and Revoke buttons of an invitation in one form. Each button is enabled only when the viewer can do its action. */
function actionsCell(viewer, invitation) {
  const id = `<input type="hidden" name="invitation" value="${escapeHtml(invitation.id)}">`;
  const resend = button({ label: COPY.resend, kind: 'secondary', type: 'submit', name: 'action', value: 'resend', disabled: !can(viewer, 'invitation.resend', invitation), attrs: { 'aria-label': COPY.resendLabel(invitation.email) } });
  const revoke = button({ label: COPY.revoke, kind: 'danger', type: 'submit', name: 'action', value: 'revoke', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { 'aria-label': COPY.revokeLabel(invitation.email) } });
  return `<form class="pending-invitations__actions" method="post" action="${INVITATION_ACTION}">${id}${resend}${revoke}</form>`;
}

/** Returns the invitations with the newest one first. Invitations sent at the same time keep their stored order. */
function newestFirst(invitations) {
  return [...invitations].sort((left, right) => Date.parse(right.sentAt) - Date.parse(left.sentAt));
}

/** Returns the list of pending invitations, expired ones included. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = newestFirst(invitations).map((invitation) =>
    tableRow({
      cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionsCell(viewer, invitation)],
      attrs: { 'data-invitation-id': invitation.id },
    }),
  );
  const heading = `<h2 class="pending-invitations__title" id="pending-invitations-title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  return `<section class="pending-invitations" id="pending-invitations" aria-labelledby="pending-invitations-title">${heading}${dataTable({ id: 'pending-invitations-table', columns, rows })}</section>`;
}
