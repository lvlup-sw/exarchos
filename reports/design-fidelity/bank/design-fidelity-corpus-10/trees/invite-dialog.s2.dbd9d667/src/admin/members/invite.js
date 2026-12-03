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

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${INVITE_COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${context.seatLimit} seats left</p>`;
}

/** Returns the invitation dialog. It holds the address field, the role field, the seat note and two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emails, value: form.emails ?? '', error: errors.emails ?? '' });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: INVITE_COPY.role, options, value: form.role ?? 'member' });
  const full = seatsLeft(context, now) === 0;
  const footer = button({ label: INVITE_COPY.cancel }) + button({ label: INVITE_COPY.send, kind: 'primary', type: 'submit', disabled: full });
  const box = dialog({ id: 'invite-dialog', title: INVITE_COPY.title, body: `${emails}${role}${seatNote(context, now)}`, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the form of one action on one invitation. */
function invitationAction(viewer, invitation, action, label, kind) {
  const allowed = can(viewer, `invitation.${action}`, invitation);
  const field = `<input type="hidden" name="id" value="${escapeHtml(invitation.id)}">`;
  const submit = button({ label, kind, type: 'submit', disabled: !allowed });
  return `<form class="invite-action" method="post" action="/admin/members/invitations/${action}">${field}${submit}</form>`;
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) => {
    const expires = isExpired(invitation, now) ? badge({ label: INVITE_COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = invitationAction(viewer, invitation, 'resend', INVITE_COPY.resend, 'secondary') + invitationAction(viewer, invitation, 'revoke', INVITE_COPY.revoke, 'danger');
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expires, actions] });
  });
  const columns = [
    { key: 'email', label: INVITE_COPY.columnEmail },
    { key: 'role', label: INVITE_COPY.columnRole },
    { key: 'expires', label: INVITE_COPY.columnExpires },
    { key: 'actions', label: INVITE_COPY.columnActions },
  ];
  const heading = `<h2 class="invite-pending__title">${INVITE_COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section id="pending-invitations">${heading}${dataTable({ columns, rows })}</section>`;
}
