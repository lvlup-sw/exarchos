import type { Event, EventType } from './types.js';
import type { EventStore } from '../events/store.js';
import type { WorkflowEvent } from '../events/schemas.js';

/** The cap of the event log. The `EVENT_LOG_MAX` environment variable sets it, and the default is 100. */
export const EVENT_LOG_MAX = (() => {
  const envVal = parseInt(process.env.EVENT_LOG_MAX || '', 10);
  return Number.isFinite(envVal) && envVal > 0 ? envVal : 100;
})();

/**
 * Appends an event to the log and increments the sequence number.
 * When the log exceeds the cap, the oldest events go first. The function returns a new array.
 */
export function appendEvent(
  events: readonly Event[],
  eventSequence: number,
  type: EventType,
  trigger: string,
  options?: { from?: string; to?: string; metadata?: Record<string, unknown> },
): { events: Event[]; eventSequence: number; event: Event } {
  const nextSequence = eventSequence + 1;

  const event: Event = {
    sequence: nextSequence,
    version: '1.0',
    timestamp: new Date().toISOString(),
    type,
    trigger,
    ...(options?.from !== undefined && { from: options.from }),
    ...(options?.to !== undefined && { to: options.to }),
    ...(options?.metadata !== undefined && { metadata: options.metadata }),
  };

  let newEvents = [...events, event];

  if (newEvents.length > EVENT_LOG_MAX) {
    newEvents = newEvents.slice(newEvents.length - EVENT_LOG_MAX);
  }

  return {
    events: newEvents,
    eventSequence: nextSequence,
    event,
  };
}

/** Counts the fix-cycle events of a compound state after its last compound-entry event. */
export function getFixCycleCount(events: readonly Event[], compoundStateId: string): number {
  let lastEntryIndex = -1;
  for (let i = events.length - 1; i >= 0; i--) {
    const evt = events[i];
    if (evt === undefined) continue;
    if (
      evt.type === 'compound-entry' &&
      evt.metadata?.compoundStateId === compoundStateId
    ) {
      lastEntryIndex = i;
      break;
    }
  }

  if (lastEntryIndex === -1) {
    return 0;
  }

  let count = 0;
  for (let i = lastEntryIndex + 1; i < events.length; i++) {
    const evt = events[i];
    if (evt === undefined) continue;
    if (
      evt.type === 'fix-cycle' &&
      evt.metadata?.compoundStateId === compoundStateId
    ) {
      count++;
    }
  }

  return count;
}

/** Returns the N most recent events from the log. */
export function getRecentEvents(events: readonly Event[], count: number): Event[] {
  if (count <= 0) return [];
  return events.slice(-count);
}

/**
 * Returns the duration of a phase in milliseconds, or null when the phase has no exit or entry transition.
 * The duration starts at the most recent entry at or before the most recent exit.
 */
export function getPhaseDuration(events: readonly Event[], phase: string): number | null {
  let entryTimestamp: string | null = null;
  let exitTimestamp: string | null = null;

  for (let i = events.length - 1; i >= 0; i--) {
    const evt = events[i];
    if (evt === undefined) continue;
    if (evt.type === 'transition' && evt.from === phase && exitTimestamp === null) {
      exitTimestamp = evt.timestamp;
    }
  }

  if (exitTimestamp === null) return null;

  for (let i = events.length - 1; i >= 0; i--) {
    const evt = events[i];
    if (evt === undefined) continue;
    if (evt.type === 'transition' && evt.to === phase) {
      if (evt.timestamp <= exitTimestamp) {
        entryTimestamp = evt.timestamp;
        break;
      }
    }
  }

  if (entryTimestamp === null) return null;

  return new Date(exitTimestamp).getTime() - new Date(entryTimestamp).getTime();
}

/** Maps the in-memory workflow log labels to their persisted event names. */
export function mapInternalToExternalType(internalType: string): string {
  const typeMap: Record<string, string> = {
    'transition': 'workflow.transition',
    'fix-cycle': 'workflow.fix-cycle',
    'phase.entered': 'phase.entered',
    'phase.exited': 'phase.exited',
    'admission.evidence-recorded': 'admission.evidence-recorded',
  };
  const stored = Object.hasOwn(typeMap, internalType) ? typeMap[internalType] : undefined;
  return stored ?? `workflow.${internalType}`;
}

/** Maps persisted stage events to the labels used by the workflow log. */
export function mapExternalToInternalType(externalType: string): string {
  if (externalType === 'workflow.transition') return 'transition';
  if (externalType === 'workflow.fix-cycle') return 'fix-cycle';
  return externalType;
}

/** Returns the N most recent events from the event store. */
export async function getRecentEventsFromStore(
  eventStore: EventStore,
  streamId: string,
  count: number,
): Promise<Array<{ type: string; timestamp: string }>> {
  if (count <= 0) return [];
  const allEvents = await eventStore.query(streamId);
  const recent = allEvents.slice(-count);
  return recent.map(e => ({ type: e.type, timestamp: e.timestamp }));
}
