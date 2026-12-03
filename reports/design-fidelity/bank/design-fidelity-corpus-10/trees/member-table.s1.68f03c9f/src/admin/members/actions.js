/** The changes of the member list. Each function returns a new list, or an error for a change that is not allowed. */
import { ROLES, can } from '#permissions';

/** Gives a member another role. */
export function changeRole(members, viewer, memberId, role) {
  const target = members.find((member) => member.id === memberId);
  if (target === undefined) return { ok: false, error: 'not-found' };
  if (!ROLES.includes(role)) return { ok: false, error: 'unknown-role' };
  if (!can(viewer, 'member.changeRole', target)) return { ok: false, error: 'forbidden' };
  return { ok: true, members: members.map((member) => (member.id === memberId ? { ...member, role } : member)) };
}

/** Removes a member from the list. */
export function removeMember(members, viewer, memberId) {
  const target = members.find((member) => member.id === memberId);
  if (target === undefined) return { ok: false, error: 'not-found' };
  if (!can(viewer, 'member.remove', target)) return { ok: false, error: 'forbidden' };
  return { ok: true, members: members.filter((member) => member.id !== memberId) };
}
