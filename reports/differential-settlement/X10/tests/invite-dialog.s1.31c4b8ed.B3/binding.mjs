/** Check over a domain: which invitations take a seat in seatsLeft(context, now). */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const NOW = '2026-03-10T12:00:00Z';
const DAY = 24 * 60 * 60 * 1000;

/** Turns the decimal strings of the cases into numbers. */
function norm(input) {
  return { ...input, seatLimit: Number(input.seatLimit), members: Number(input.members), open: Number(input.open), expired: Number(input.expired) };
}

function iso(ms) {
  return new Date(ms).toISOString().replace('.000Z', 'Z');
}

/** Builds the context. Open invitations are 1 day old, or 7 days less 1 second with openAge "edge". Expired ones are 9 days old, or exactly 7 days with expiredAge "edge". */
export function buildContext(raw) {
  const input = norm(raw);
  const now = Date.parse(NOW);
  const members = [];
  for (let i = 0; i < input.members; i += 1) {
    members.push({ id: `m-${i + 1}`, name: `Member ${i + 1}`, email: `member${i + 1}@northwind.example`, role: i === 0 ? 'owner' : 'member' });
  }
  const invitations = [];
  const openAge = input.openAge === 'edge' ? 7 * DAY - 1000 : DAY;
  for (let i = 0; i < input.open; i += 1) {
    invitations.push({ id: `i-o${i + 1}`, email: `open${i + 1}@partner.example`, role: 'member', sentAt: iso(now - openAge) });
  }
  const expiredAge = input.expiredAge === 'edge' ? 7 * DAY : 9 * DAY;
  for (let i = 0; i < input.expired; i += 1) {
    invitations.push({ id: `i-x${i + 1}`, email: `expired${i + 1}@partner.example`, role: 'viewer', sentAt: iso(now - expiredAge) });
  }
  return { seatLimit: input.seatLimit, members, invitations };
}

export function isValid(raw) {
  const input = norm(raw);
  return input && Number.isInteger(input.seatLimit) && Number.isInteger(input.members) && Number.isInteger(input.open) && Number.isInteger(input.expired);
}

export async function observe(root, input) {
  try {
    const model = await import(pathToFileURL(join(root, 'src/admin/members/model.js')).href);
    if (typeof model.seatsLeft !== 'function') return { error: 'seatsLeft is missing from src/admin/members/model.js' };
    const value = await model.seatsLeft(buildContext(input), NOW);
    return { seatsLeft: typeof value === 'string' ? Number(value.trim()) : value };
  } catch (error) {
    return { error: String((error && error.message) || error).slice(0, 200) };
  }
}

/**
 * Seats decision: each member and each open invitation holds one seat, and the count never goes below zero.
 * The designer left the expired case to the builder, so an expired invitation may hold a seat or not, the same for all.
 */
export function predicate(raw, observed) {
  const input = norm(raw);
  if (!observed || typeof observed.seatsLeft !== 'number' || !Number.isFinite(observed.seatsLeft)) return false;
  const withoutExpired = Math.max(0, input.seatLimit - input.members - input.open);
  const withExpired = Math.max(0, input.seatLimit - input.members - input.open - input.expired);
  return observed.seatsLeft === withoutExpired || observed.seatsLeft === withExpired;
}
