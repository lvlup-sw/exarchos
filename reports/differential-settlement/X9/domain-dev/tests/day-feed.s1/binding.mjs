import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const KINDS = ['deploy', 'alert', 'note'];

function buildEvents(kinds) {
  return kinds.map((kind, i) => ({
    id: `ev-${900 + i}`,
    kind,
    at: `2026-03-1${i % 3}T0${i % 10}:15:00Z`,
    actor: 'Mira Okafor',
    title: `Event ${i}`,
  }));
}

export async function observe(root, input) {
  let stateMod;
  let activity;
  try {
    stateMod = await import(pathToFileURL(join(root, 'src/store/state.js')).href);
    activity = await import(pathToFileURL(join(root, 'src/dashboard/activity.js')).href);
  } catch (err) {
    return { error: `load: ${String(err && err.message)}` };
  }
  if (typeof activity.feedStatus !== 'function') return { error: 'feedStatus is not exported' };
  const state = stateMod.createState({
    now: '2026-03-12T09:30:00Z',
    workspace: { name: 'Harbor', utcOffsetMinutes: 120 },
    activity: { status: input.status, events: buildEvents(input.kinds) },
  });
  const query = { range: '7d' };
  if (input.filter !== null && input.filter !== undefined) query.kind = input.filter;
  const eventCount = stateMod.createState === undefined ? -1 : state.activity.events.length;
  try {
    const status = await activity.feedStatus(state, query);
    return { status, eventCount, storeStatus: state.activity.status };
  } catch (err) {
    return { error: `feedStatus threw: ${String(err && err.message)}` };
  }
}

function required(input) {
  if (input.status === 'loading') return 'loading';
  if (input.kinds.length === 0) return 'empty';
  if (input.filter === null || input.filter === undefined) return 'ready';
  return input.kinds.includes(input.filter) ? 'ready' : 'no-match';
}

export function predicate(input, observed) {
  if (!observed || observed.error) return false;
  if (observed.eventCount !== input.kinds.length) return false;
  if (observed.storeStatus !== input.status) return false;
  return observed.status === required(input);
}

export function isValid(input) {
  return input && ['loading', 'ready'].includes(input.status) && Array.isArray(input.kinds)
    && input.kinds.every((k) => KINDS.includes(k))
    && (input.filter === null || KINDS.includes(input.filter));
}
