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

/** Returns the seat note. With no free seat it reads "No seats left" in the error tone. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${INVITE_COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${context.seatLimit} seats left</p>`;
}

/** Returns the invitation dialog. It holds the address field, the role field, the seat note and two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const error = errors.emails ?? '';
  const attrs = { autofocus: true, required: true };
  if (error !== '') attrs['aria-describedby'] = 'invite-emails-error';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emails, value: form.emails ?? '', error, attrs });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: INVITE_COPY.role, options, value: form.role ?? 'member' });
  const full = seatsLeft(context, now) === 0;
  const footer = button({ label: INVITE_COPY.cancel }) + button({ label: INVITE_COPY.send, kind: 'primary', type: 'submit', disabled: full });
  const body = `<div class="invite-fields">${emails}${role}${seatNote(context, now)}</div>`;
  const frame = dialog({ id: 'invite-dialog', title: INVITE_COPY.title, body, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${frame}</form>`;
}

/** Returns one small form with one button for an invitation. */
function invitationAction(viewer, invitation, action, label, kind) {
  const hidden = `<input type="hidden" name="id" value="${escapeHtml(invitation.id)}">`;
  const submit = button({ label, kind, type: 'submit', disabled: !can(viewer, `invitation.${action}`, invitation) });
  return `<form method="post" action="/admin/members/invitations/${action}">${hidden}${submit}</form>`;
}

/** Returns the list of the pending invitations, newest first. A team with no invitation gets no list. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const sorted = [...invitations].sort((left, right) => Date.parse(right.sentAt) - Date.parse(left.sentAt));
  const columns = [
    { key: 'email', label: INVITE_COPY.columnEmail },
    { key: 'role', label: INVITE_COPY.columnRole },
    { key: 'expires', label: INVITE_COPY.columnExpires },
    { key: 'actions', label: INVITE_COPY.columnActions },
  ];
  const rows = sorted.map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: INVITE_COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = `<div class="invite-actions">${invitationAction(viewer, invitation, 'resend', INVITE_COPY.resend, 'secondary')}${invitationAction(viewer, invitation, 'revoke', INVITE_COPY.revoke, 'danger')}</div>`;
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions] });
  });
  const table = dataTable({ columns, rows });
  return `<section id="pending-invitations"><h2>${INVITE_COPY.pending} (${invitations.length})</h2>${table}</section>`;
}
