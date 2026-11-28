/**
 * The event-sourcing version of the state document. The prepare bootstrap stamps it on the document that it writes.
 * A document with this `_esVersion` takes its facts from the event log.
 */
export const CURRENT_ES_VERSION = 2;
