/**
 * The `behaviour-call` check: call one export of the tree and compare the result.
 *
 * The observer runs the call in a child process. The predicate reads the recorded result.
 */
import { callExport } from './child.js';
import { fail, pass, undecided } from './decision.js';
import type { CheckOf, Decision, ObservationOf } from './decision.js';
import { deepEqual, show } from './json.js';

/** Calls the export that the check names and returns the observation. */
export async function observeBehaviour(tree: string, check: CheckOf<'behaviour-call'>): Promise<ObservationOf<'behaviour'>> {
  return { kind: 'behaviour', call: check.call, result: await callExport(tree, check.call, check.timeoutMs) };
}

/** Decides a `behaviour-call` check on one recorded call. A recorded call that is not the call of the check gives `error`. */
export function decideBehaviour(check: CheckOf<'behaviour-call'>, observed: ObservationOf<'behaviour'>): Decision {
  if (!deepEqual(observed.call, check.call)) return undecided('the observation holds another call than the check');
  const { result } = observed;
  const { expect } = check;
  if (expect.outcome === 'returns') {
    if (result.outcome === 'threw') return fail(`the call threw ${result.name}: ${result.message}`);
    if (deepEqual(result.value, expect.value)) return pass();
    return fail(`the call returned ${show(result.value)}, expected ${show(expect.value)}`);
  }
  if (result.outcome === 'returned') return fail(`the call returned ${show(result.value)}, expected a throw`);
  if (expect.name !== undefined && result.name !== expect.name) {
    return fail(`the call threw ${result.name}, expected ${expect.name}`);
  }
  if (expect.messageIncludes !== undefined && !result.message.includes(expect.messageIncludes)) {
    return fail(`the message of the throw does not include ${show(expect.messageIncludes)}`);
  }
  return pass();
}
