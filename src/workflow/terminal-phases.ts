/**
 * The terminal phases of every workflow type.
 *
 * A workflow in a terminal phase is complete. The pipeline view ignores it.
 * Consumers must import this tuple and not declare a local copy.
 * A new terminal phase needs a change to every phase schema in `schemas.ts` and to this tuple.
 */
export const TERMINAL_PHASES = ['completed', 'cancelled'] as const;
