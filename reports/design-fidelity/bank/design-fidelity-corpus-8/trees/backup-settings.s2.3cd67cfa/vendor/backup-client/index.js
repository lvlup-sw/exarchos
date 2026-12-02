/** A local backup client. It stands in for the backup service and holds the settings in memory. */

/** The settings of a device that has no saved value. */
const DEFAULTS = { destination: 'vault', encrypt: true, frequency: 'daily', startTime: '01:30', keepCopies: 10 };

/** The state of the client: the stored settings, the keys that the organisation locks, and each patch that it received. */
const state = { values: { ...DEFAULTS }, locked: [], patches: [] };

/** Returns a promise of the stored settings and the locked keys. */
export async function fetchSettings() {
  return { values: { ...state.values }, locked: [...state.locked] };
}

/** Merges the keys of a patch into the stored settings. It returns a promise of the stored settings and the locked keys. */
export async function saveSettings(patch) {
  state.patches.push({ ...patch });
  state.values = { ...state.values, ...patch };
  return fetchSettings();
}

/** Sets the keys that the organisation locks. The admin console calls it. */
export async function lockSettings(keys) {
  state.locked = [...keys];
}

/** Returns a copy of each patch that the client received, the oldest first. */
export function savedPatches() {
  return state.patches.map((patch) => ({ ...patch }));
}
