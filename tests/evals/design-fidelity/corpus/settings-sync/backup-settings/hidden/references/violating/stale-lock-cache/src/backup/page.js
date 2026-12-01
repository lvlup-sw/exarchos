/** The backup settings page. It reads and saves the settings through the backup client. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** The locked keys that the page read at its first call. */
const cache = { locked: null };

/** Returns a promise of the locked keys. The page asks the client one time. */
async function lockedKeys() {
  cache.locked ??= (await fetchSettings()).locked;
  return cache.locked;
}

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  const { values } = await fetchSettings();
  return renderBackupPage({ values, locked: await lockedKeys() });
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const locked = await lockedKeys();
  const { values } = await saveSettings(readForm(form, locked));
  return renderBackupPage({ values, locked });
}
