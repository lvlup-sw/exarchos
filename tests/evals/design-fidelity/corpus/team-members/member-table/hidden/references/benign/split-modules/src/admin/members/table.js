/** The member table of the members screen. */
import { badge, checkbox, dataTable, tableRow } from '#ui-kit';

import { formatDate } from '../../shared/format.js';
import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { displayName, lastActiveLabel, roleLabel } from './model.js';

/** The label and the tone of the badge of each role. A role that is not listed shows its stored label. */
const BADGES = {
  owner: { tone: 'highlight' },
  viewer: { label: COPY.readOnly },
};

/** The head cells of the table, in order. The first one holds the checkbox that selects each member. */
const HEADS = [
  ['select', () => checkbox({ name: 'select-all', label: COPY.selectAll })],
  ['member', () => COPY.columnMember],
  ['role', () => COPY.columnRole],
  ['lastActive', () => COPY.columnLastActive],
  ['joined', () => COPY.columnJoined],
];

/** Returns the cells of one member, in the order of the head cells. */
function cellsOf(member, selected, now) {
  const { label = roleLabel(member.role), tone = 'neutral' } = BADGES[member.role] ?? {};
  return [
    checkbox({ name: 'member', value: member.id, label: `${COPY.selectOne} ${member.name}`, checked: selected }),
    [`<span class="members__name">${escapeHtml(displayName(member.name))}</span>`, `<span class="members__email">${escapeHtml(member.email)}</span>`].join(''),
    badge({ label, tone }),
    escapeHtml(lastActiveLabel(member.lastActiveAt, now)),
    escapeHtml(formatDate(member.joinedAt)),
  ];
}

/** Returns the table for the given members. `selected` is the set of the selected ids. */
export function memberTable(members, selected, now) {
  const rows = members.map((member) => tableRow({ cells: cellsOf(member, selected.has(member.id), now), selected: selected.has(member.id), attrs: { 'data-member-id': member.id } }));
  return dataTable({ id: 'members-table', columns: HEADS.map(([key, label]) => ({ key, label: label() })), rows });
}
