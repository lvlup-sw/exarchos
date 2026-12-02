/** The text of the members screen and of the invitation form. */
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
  columnExpires: 'Expires',
  columnActions: 'Actions',
  expired: 'Expired',
  resend: 'Resend',
  revoke: 'Revoke',
};

/** Returns the seat note for free seats. */
export function seatsNote(free, limit) {
  return free === 0 ? COPY.seatsNone : `${free} of ${limit} seats left`;
}
