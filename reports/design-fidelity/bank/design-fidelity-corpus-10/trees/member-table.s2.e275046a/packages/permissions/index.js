/** The permission rules of the console. A screen asks this package what a person can do. */

/** The roles, from the highest rank to the lowest. */
export const ROLES = ['owner', 'admin', 'member', 'viewer'];

/** The roles that an admin manages. */
const MANAGED_BY_ADMIN = ['member', 'viewer'];

/** Returns the rank of a role. The owner has rank 0, and an unknown role comes last. */
export function roleRank(role) {
  const index = ROLES.indexOf(role);
  return index === -1 ? ROLES.length : index;
}

/** Tells if the viewer manages a person or an invitation that has the given role. */
function manages(viewer, role) {
  if (viewer.role === 'owner') return true;
  return viewer.role === 'admin' && MANAGED_BY_ADMIN.includes(role);
}

/** The rule of each action. A rule reads the viewer and the target of the action. */
const RULES = {
  'member.invite': (viewer) => viewer.role === 'owner' || viewer.role === 'admin',
  'member.changeRole': (viewer, target) => target.id !== viewer.id && manages(viewer, target.role),
  'member.remove': (viewer, target) => target.id !== viewer.id && target.role !== 'owner' && manages(viewer, target.role),
  'invitation.resend': (viewer, target) => manages(viewer, target.role),
  'invitation.revoke': (viewer, target) => manages(viewer, target.role),
};

/** Tells if the viewer can do the action on the target. An unknown action is never allowed. */
export function can(viewer, action, target = {}) {
  const rule = RULES[action];
  return rule === undefined ? false : rule(viewer, target);
}

/** Returns the roles that the viewer can give to another person, from the highest rank to the lowest. */
export function assignableRoles(viewer) {
  if (viewer.role === 'owner') return [...ROLES];
  if (viewer.role === 'admin') return [...MANAGED_BY_ADMIN];
  return [];
}
