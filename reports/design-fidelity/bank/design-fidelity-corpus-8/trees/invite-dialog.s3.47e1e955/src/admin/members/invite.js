/** The invitation form of one address and the function that reads it, the invitation dialog, and the list of pending invitations. */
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

/** Returns the role that the Role field of the dialog selects. The chosen role stays when the viewer can give it. Else `member` is the choice, or the first role that the viewer can give. */
function selectedRole(roles, chosen) {
  if (roles.includes(chosen)) return chosen;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the seat note of the dialog. With no free seat, the note has the error colour. */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${COPY.seatsNone}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${escapeHtml(COPY.seatsLeft(free, limit))}</p>`;
}

/**
 * Returns the invitation dialog: the address field, the Role field, the seat note, and the buttons Cancel and Send invitations.
 * After a refused form, the fields keep the text and the role, and the address field shows the error.
 * A viewer who cannot invite gets no dialog.
 */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  if (!can(viewer, 'member.invite') || roles.length === 0) return '';
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form.role ?? 'member') });
  const cancel = button({ label: COPY.dialogCancel, type: 'button' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 });
  const body = `${emails}${role}${seatNote(free, context.seatLimit)}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the expiry cell of an invitation. An expired invitation shows the red badge, and each other one shows plain text. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.expired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the buttons Resend and Revoke of an invitation. A button is enabled only when the viewer can do its action on the invitation. */
function invitationActions(viewer, invitation) {
  const data = { 'data-invitation-id': invitation.id };
  const resend = button({ label: COPY.resend, disabled: !can(viewer, 'invitation.resend', invitation), attrs: { ...data, 'data-action': 'resend' } });
  const revoke = button({ label: COPY.revoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { ...data, 'data-action': 'revoke' } });
  return `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
}

/** The columns of the table of pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.columnEmail },
  { key: 'role', label: COPY.columnRole },
  { key: 'expires', label: COPY.columnExpires },
  { key: 'actions', label: COPY.columnActions },
];

/** Returns the section of the pending invitations in the order of the store, expired ones included. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) =>
    tableRow({
      cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), invitationActions(viewer, invitation)],
      attrs: { 'data-invitation-id': invitation.id },
    }),
  );
  const heading = `<h2 class="pending-invitations__title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${dataTable({ columns: PENDING_COLUMNS, rows })}</section>`;
}
