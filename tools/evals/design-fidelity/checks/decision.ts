/**
 * The result of a predicate: a status and a message for a person.
 *
 * `error` means that the runner did not decide. It never means that the tree is wrong.
 */
import type { Check, CheckKind, CheckStatus, Observation, ObservationKind } from '../schema.js';

/** The check of one kind. */
export type CheckOf<K extends CheckKind> = Extract<Check, { kind: K }>;

/** The observation of one kind. */
export type ObservationOf<K extends ObservationKind> = Extract<Observation, { kind: K }>;

/** What a predicate gives for one observation. */
export interface Decision {
  readonly status: CheckStatus;
  readonly message: string;
}

/** Returns a `pass` decision. */
export function pass(message = ''): Decision {
  return { status: 'pass', message };
}

/** Returns a `fail` decision. */
export function fail(message: string): Decision {
  return { status: 'fail', message };
}

/** Returns an `error` decision. */
export function undecided(message: string): Decision {
  return { status: 'error', message };
}

/** Returns the worst decision of a list: an error before a fail, a fail before a pass. An empty list passes. */
export function worst(decisions: readonly Decision[]): Decision {
  return (
    decisions.find((decision) => decision.status === 'error') ??
    decisions.find((decision) => decision.status === 'fail') ??
    decisions[0] ??
    pass()
  );
}
