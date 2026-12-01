/** The backup client of the page. It has the functions of the package `@example/backup-client`. */

/** The stored settings of this device and the keys that the organisation locks. */
const stored = { values: { destination: 'vault', encrypt: true, frequency: 'daily', startTime: '01:30', keepCopies: 10 }, locked: [] };

/** Returns a promise of the stored settings and the locked keys. */
export async function fetchSettings() {
  return { values: { ...stored.values }, locked: [...stored.locked] };
}

/** Merges the keys of a patch into the stored settings. It returns a promise of the stored settings and the locked keys. */
export async function saveSettings(patch) {
  Object.assign(stored.values, patch);
  return fetchSettings();
}
