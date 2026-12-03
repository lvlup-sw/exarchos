/** The member export. Finance imports this file, so its columns and its order are fixed. */
import { formatIsoDate } from '../../shared/format.js';

import { roleLabel, sortMembers } from './model.js';

/** Returns one field of a line. A field with a comma, a quote or a line end is quoted. */
function field(value) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** Returns the members as CSV text: one head line, then one line for each member. */
export function membersCsv(members) {
  const lines = sortMembers(members).map((member) => [member.name, member.email, roleLabel(member.role), formatIsoDate(member.joinedAt)].map(field).join(','));
  return `${['name,email,role,joined', ...lines].join('\n')}\n`;
}
