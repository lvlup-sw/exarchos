/** The stored data of the team. A real store replaces this module later, with the same functions. */
import { seatUsage } from './model.js';

/** The number of seats of the plan. */
export const SEAT_LIMIT = 10;

/** The members of the team, in the order of the store. */
const MEMBERS = [
  { id: 'm-4', name: 'Priya Raman', email: 'priya@northwind.example', role: 'member', lastActiveAt: '2026-03-03T12:00:00Z', joinedAt: '2025-01-20T10:00:00Z' },
  { id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner', lastActiveAt: '2026-03-10T11:40:00Z', joinedAt: '2024-01-15T09:00:00Z' },
  { id: 'm-6', name: 'Wen Zhao', email: 'wen@northwind.example', role: 'viewer', lastActiveAt: '2026-02-08T12:00:00Z', joinedAt: '2025-11-02T15:30:00Z' },
  { id: 'm-3', name: 'Bea Lindqvist', email: 'bea@northwind.example', role: 'admin', lastActiveAt: '2026-03-10T09:00:00Z', joinedAt: '2024-06-12T08:00:00Z' },
  { id: 'm-2', name: 'Omar Haddad', email: 'Omar.Haddad@northwind.example', role: 'owner', lastActiveAt: '2026-03-09T08:00:00Z', joinedAt: '2024-02-01T11:00:00Z' },
  { id: 'm-5', name: 'Tomas Vidal', email: 'tomas@northwind.example', role: 'member', lastActiveAt: null, joinedAt: '2025-09-08T13:00:00Z' },
];

/** The invitations that nobody accepted yet. */
const INVITATIONS = [
  { id: 'i-1', email: 'kai@partner.example', role: 'member', sentAt: '2026-03-08T12:00:00Z' },
  { id: 'i-2', email: 'lena@partner.example', role: 'admin', sentAt: '2026-03-04T09:00:00Z' },
  { id: 'i-3', email: 'noor@partner.example', role: 'viewer', sentAt: '2026-03-01T12:00:00Z' },
];

/** The last changes of the team. */
const EVENTS = [
  { id: 'e-1', at: '2026-03-08T12:00:00Z', actor: 'Dana Whitfield', action: 'Invited', target: 'kai@partner.example' },
  { id: 'e-2', at: '2026-03-04T09:00:00Z', actor: 'Bea Lindqvist', action: 'Invited', target: 'lena@partner.example' },
  { id: 'e-3', at: '2026-02-20T16:00:00Z', actor: 'Dana Whitfield', action: 'Changed role', target: 'Bea Lindqvist' },
];

/** Returns a copy of the members. */
export function listMembers() {
  return MEMBERS.map((member) => ({ ...member }));
}

/** Returns a copy of the invitations. */
export function listInvitations() {
  return INVITATIONS.map((invitation) => ({ ...invitation }));
}

/** Returns a copy of the events of the audit log. */
export function listEvents() {
  return EVENTS.map((event) => ({ ...event }));
}

/** Returns the seat breakdown of the team at a time. It builds the context from the stored members, invitations and seat limit. */
export function currentSeatUsage(now) {
  return seatUsage({ seatLimit: SEAT_LIMIT, members: listMembers(), invitations: listInvitations() }, now);
}
