/** The text of the members screen and of the invitation form. */
export const COPY = {
  title: 'Members',
  search: 'Search members',
  exportCsv: 'Export CSV',
  selectAll: 'Select all members',
  selectMember: 'Select',
  columnMember: 'Member',
  columnRole: 'Role',
  columnLastActive: 'Last active',
  columnJoined: 'Joined',
  bulkActions: 'Bulk actions',
  bulkChangeRole: 'Change role',
  bulkRemove: 'Remove',
  loading: 'Loading members…',
  loadError: 'Members could not be loaded.',
  retry: 'Try again',
  emptyNoMembers: 'No members yet',
  inviteEmail: 'Email address',
  inviteRole: 'Role',
  inviteSend: 'Send invitation',
  inviteInvalid: 'Enter a valid email address.',
};

/** Returns the heading of the empty state for a search text. */
export function noMatchTitle(query) {
  return `No members match “${query}”`;
}
