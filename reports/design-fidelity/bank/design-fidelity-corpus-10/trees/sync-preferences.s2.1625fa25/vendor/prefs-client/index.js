/** A local preferences client. It stands in for the settings service and holds the preferences in memory. */

/** The preferences of a device that has no saved value. */
const DEFAULTS = { syncEnabled: true, interval: 30, wifiOnly: false, conflictPolicy: 'ask', deviceName: 'This device' };

/** The state of the client: the stored preferences and each patch that it received. */
const state = { stored: { ...DEFAULTS }, patches: [] };

/** Returns a copy of the stored preferences. */
export function readPreferences() {
  return { ...state.stored };
}

/** Merges the keys of a patch into the stored preferences. It returns a copy of the stored preferences. */
export function writePreferences(patch) {
  state.patches.push({ ...patch });
  state.stored = { ...state.stored, ...patch };
  return { ...state.stored };
}

/** Returns a copy of each patch that the client received, the oldest first. */
export function writeLog() {
  return state.patches.map((patch) => ({ ...patch }));
}
