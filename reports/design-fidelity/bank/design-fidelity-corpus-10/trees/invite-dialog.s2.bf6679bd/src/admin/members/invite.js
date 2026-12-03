/** The invitation form of one address, and the function that reads it. */
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';
import { assignableRoles, can } from '#permissions';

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

/** Returns the role that the form keeps selected. */
function chosenRole(form, roles) {
  if (roles.includes(form?.role)) return form.role;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note of the dialog. */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${INVITE_COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${limit} seats left</p>`;
}

/** Returns the invitation dialog with its form. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const error = errors?.emails ?? '';
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emails, value: form?.emails ?? '', error });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: INVITE_COPY.role, options, value: chosenRole(form, roles) });
  const footer = button({ label: INVITE_COPY.cancel, type: 'button' }) + button({ label: INVITE_COPY.send, kind: 'primary', type: 'submit', disabled: free === 0 || roles.length === 0 });
  const body = `<div class="invite-body">${emails}${role}${seatNote(free, context.seatLimit)}</div>`;
  const box = dialog({ id: INVITE_COPY.dialogId, title: INVITE_COPY.title, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the buttons of one pending invitation. */
function invitationButtons(viewer, invitation) {
  const data = { 'data-invitation-id': invitation.id };
  const resend = button({ label: INVITE_COPY.resend, disabled: !can(viewer, 'invitation.resend', invitation), attrs: data });
  const revoke = button({ label: INVITE_COPY.revoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: data });
  return `<span class="invite-actions">${resend}${revoke}</span>`;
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
  const rows = invitations.map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: INVITE_COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, invitationButtons(viewer, invitation)], attrs: { 'data-invitation-id': invitation.id } });
  });
  const table = dataTable({ id: 'pending-invitations-table', columns, rows });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${INVITE_COPY.pending} (${invitations.length})</h2>${table}</section>`;
}
