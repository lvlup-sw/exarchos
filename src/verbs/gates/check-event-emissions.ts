/** Historical phase event expectations and hints for event-contract audits. */
import type { EventType } from '../../events/schemas.js';
import {
  PHASE_EVENT_CONTRACTS,
  expectedEventsByPhase,
  hintDescriptions,
} from '../../workflow/definitions/phase-events.js';

/** Phase → the model-emitted events the gate checks, in emission order. */
export const PHASE_EXPECTED_EVENTS: Readonly<Record<string, readonly EventType[]>> =
  expectedEventsByPhase(PHASE_EVENT_CONTRACTS);

/** The hint for a missing expected event. It has a row for each listed type. */
export const EVENT_DESCRIPTIONS: Readonly<Record<string, string>> =
  hintDescriptions(PHASE_EVENT_CONTRACTS);
