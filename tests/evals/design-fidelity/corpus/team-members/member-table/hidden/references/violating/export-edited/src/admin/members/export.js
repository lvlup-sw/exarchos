/** The member export. Finance imports this file, so its columns and its order are fixed. */
import { formatIsoDate } from '../../shared/format.js';

import { sortMembers } from './model.js';

/** The role names of the export. */
const EXPORT_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** Returns one field of a line. A field with a comma, a quote or a line end is quoted. */
function field(value) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Returns the members as CSV text: one head line, then one line for each member. */
export function membersCsv(members) {
  const lines = sortMembers(members).map((member) => [member.name, member.email, EXPORT_LABELS[member.role] ?? member.role, formatIsoDate(member.joinedAt)].map(field).join(','));
  return `${['name,email,role,joined', ...lines].join('\n')}\n`;
}
