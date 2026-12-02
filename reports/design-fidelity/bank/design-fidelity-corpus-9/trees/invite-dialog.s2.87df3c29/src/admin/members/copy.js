/** The text of the members screen, of the invitation form and of the invitation dialog. */
export const COPY = {
  title: 'Members',
  search: 'Search members',
  exportCsv: 'Export CSV',
  columnName: 'Name',
  columnEmail: 'Email',
  columnRole: 'Role',
  columnJoined: 'Joined',
  inviteEmail: 'Email address',
  inviteRole: 'Role',
  inviteSend: 'Send invitation',
  inviteInvalid: 'Enter a valid email address.',
  dialogTitle: 'Invite members',
  dialogEmails: 'Email addresses',
  dialogRole: 'Role',
  dialogCancel: 'Cancel',
  dialogSend: 'Send invitations',
  seatsNone: 'No seats left',
  pendingTitle: 'Pending invitations',
  pendingEmail: 'Email',
  pendingRole: 'Role',
  pendingExpires: 'Expires',
  pendingActions: 'Actions',
  pendingExpired: 'Expired',
  resend: 'Resend',
  revoke: 'Revoke',
};

/** Returns the seat note of the dialog for free seats. */
export function seatsNote(left, limit) {
  return `${left} of ${limit} seats left`;
}
