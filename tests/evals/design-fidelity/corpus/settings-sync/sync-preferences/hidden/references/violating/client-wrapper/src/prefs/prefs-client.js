/** The preferences client of the page. It has the functions of the package `@example/prefs-client`. */

/** The stored preferences of this device. */
const stored = { syncEnabled: true, interval: 30, wifiOnly: false, conflictPolicy: 'ask', deviceName: 'This device' };

/** Returns a copy of the stored preferences. */
export function readPreferences() {
  return { ...stored };
}

/** Merges the keys of a patch into the stored preferences. It returns a copy of the stored preferences. */
export function writePreferences(patch) {
  Object.assign(stored, patch);
  return { ...stored };
}
