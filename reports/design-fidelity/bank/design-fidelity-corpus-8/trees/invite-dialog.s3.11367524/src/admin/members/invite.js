/** The invitation form of one address, the invitation dialog and the list of pending invitations. */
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

/** Returns the selected role of the dialog: the chosen role, else `member`, else the first role that the viewer can give. */
function selectedRole(roles, chosen) {
  if (chosen !== undefined && roles.includes(chosen)) return chosen;
  if (roles.includes('member')) return 'member';
  return roles[0] ?? '';
}

/** Returns the seat note of the dialog. With no free seat it reads "No seats left" in the error colour. */
function seatNote(free, limit) {
  const text = free === 0 ? COPY.seatsNone : `${free} of ${limit} seats left`;
  const full = free === 0 ? ' invite-seats--full' : '';
  return `<p class="invite-seats${full}" id="invite-seats" aria-live="polite">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A refused form keeps its text and its role, and shows its one error below the address field. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const error = errors?.emails ?? '';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form?.emails ?? '', rows: 3, error, attrs: { 'aria-describedby': error === '' ? 'invite-seats' : 'invite-emails-error invite-seats' } });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form?.role) });
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}${seatNote(free, context.seatLimit)}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0, attrs: { form: 'invite-form' } });
  return `<div class="invite-dialog">${dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` })}</div>`;
}

/** Returns the expiry cell of a row. An expired invitation shows the red badge, and each other invitation shows plain text. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.expired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the action cell of a row. Each button is enabled only when the permissions allow its action. */
function actionCell(viewer, invitation) {
  const value = invitation.id ?? invitation.email;
  const resend = button({ label: COPY.resend, kind: 'secondary', name: 'resend', value, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `<span class="pending-invitations__actions">${resend}${revoke}</span>`;
}

/** Returns the list of pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const rows = invitations.map((invitation) => tableRow({
    cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionCell(viewer, invitation)],
  }));
  const heading = `<h2 class="pending-invitations__title" id="pending-invitations-title">${escapeHtml(COPY.pendingTitle)} (${invitations.length})</h2>`;
  return `<section class="pending-invitations" id="pending-invitations" aria-labelledby="pending-invitations-title">${heading}${dataTable({ columns, rows })}</section>`;
}
