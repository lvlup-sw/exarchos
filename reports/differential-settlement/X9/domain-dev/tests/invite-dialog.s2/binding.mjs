/** Checks the order of the known-address error and the seat error of validateInvite over the domain of the form. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const NOW = '2026-03-10T12:00:00Z';
const DAY = 24 * 60 * 60 * 1000;
const ago = (days) => new Date(new Date(NOW).getTime() - days * DAY).toISOString();
const KNOWN = 'kai@partner.example';

/** Builds the form and the context of one input. */
function build(input) {
  const members = [{ id: 'm-1', name: 'Dana Whitfield', email: 'dana@northwind.example', role: 'owner' }];
  const invitations = [];
  if (input.known === 'member') members.push({ id: 'm-2', name: 'Kai Berg', email: 'Kai@Partner.example', role: 'member' });
  if (input.known === 'invited') invitations.push({ id: 'i-1', email: KNOWN, role: 'member', sentAt: ago(1) });
  if (input.known === 'expired') invitations.push({ id: 'i-1', email: KNOWN, role: 'member', sentAt: ago(8) });
  const open = input.known === 'invited' ? 1 : 0;
  const seatLimit = members.length + open + Number(input.free);
  const fresh = Array.from({ length: Number(input.fresh) }, (_, i) => `new${i + 1}@partner.example`);
  const emails = input.known === 'none' ? fresh : input.pos === 'first' ? [KNOWN, ...fresh] : [...fresh, KNOWN];
  return { form: { emails: emails.join(', '), role: 'member' }, context: { seatLimit, members, invitations }, count: emails.length };
}

export function isValid(input) {
  const count = Number(input.fresh) + (input.known === 'none' ? 0 : 1);
  return count >= 1 && count <= 10;
}

export async function observe(root, input) {
  const { form, context } = build(input);
  try {
    const model = await import(pathToFileURL(join(root, 'src/admin/members/model.js')).href);
    if (typeof model.validateInvite !== 'function') return { missing: 'validateInvite' };
    const result = await model.validateInvite(form, context, NOW);
    return { ok: result?.ok ?? null, error: result?.errors?.emails ?? null };
  } catch (error) {
    return { thrown: String(error?.message ?? error) };
  }
}

function seatError(free) {
  if (free === 0) return 'No seats left.';
  return `Only ${free} ${free === 1 ? 'seat' : 'seats'} left.`;
}

export function predicate(input, observed) {
  if (observed === null || typeof observed !== 'object' || !('ok' in observed)) return false;
  const free = Number(input.free);
  const { count } = build(input);
  const norm = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
  if (input.known === 'member') return observed.ok === false && norm(observed.error) === `${KNOWN} is already a member.`;
  if (input.known === 'invited') return observed.ok === false && norm(observed.error) === `${KNOWN} is already invited.`;
  if (count > free) return observed.ok === false && norm(observed.error) === seatError(free);
  return observed.ok === true;
}
