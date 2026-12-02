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

/** Returns the role that the form selects. A role that the viewer cannot give falls back to member, then to the first role. */
function chosenRole(form, roles) {
  if (roles.includes(form.role)) return form.role;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the seat note. */
function seatNote(left, limit) {
  const text = left === 0 ? COPY.noSeats : `${left} of ${limit} seats left`;
  return `<p class="invite-seats${left === 0 ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the dialog that invites several people. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  if (!can(viewer, 'member.invite')) return '';
  const roles = assignableRoles(viewer);
  const left = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.inviteEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options: roles.map((value) => ({ value, label: roleLabel(value) })), value: chosenRole(form, roles) });
  const body = `${emails}${role}${seatNote(left, context.seatLimit)}`;
  const footer = `${button({ label: COPY.inviteCancel, attrs: { 'data-action': 'close' } })}${button({ label: COPY.inviteSendMany, kind: 'primary', type: 'submit', disabled: left === 0 || roles.length === 0 })}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.inviteTitle, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const act = (action, label, kind) => button({ label, kind, disabled: !can(viewer, `invitation.${action}`, invitation), attrs: { 'data-action': action, 'data-invitation-id': invitation.id } });
  const actions = `${act('resend', COPY.resend, 'secondary')} ${act('revoke', COPY.revoke, 'danger')}`;
  return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions] });
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const table = dataTable({ columns, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="invite-pending" id="pending-invitations"><h2>${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
