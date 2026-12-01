/** The backup settings page. This module holds the stored settings. */
import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** The stored settings of this device and the keys that the organisation locks. */
const stored = { values: { destination: 'vault', encrypt: true, frequency: 'daily', startTime: '01:30', keepCopies: 10 }, locked: [] };

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage({ values: { ...stored.values }, locked: [...stored.locked] });
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  Object.assign(stored.values, readForm(form, stored.locked));
  return loadPage();
}
