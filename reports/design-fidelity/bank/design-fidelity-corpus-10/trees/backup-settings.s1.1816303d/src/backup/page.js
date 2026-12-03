/** The backup settings page. The backup client is the only store of the settings and of the locked keys. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/**
 * Saves the settings of a submitted form, without the locked ones, and returns a promise of the page for the stored settings.
 * A form with a value that is not valid rejects with the `RangeError` of `readForm` and saves nothing.
 */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  const settings = readForm(form, locked);
  const patch = Object.fromEntries(Object.entries(settings).filter(([key]) => !locked.includes(key)));
  return renderBackupPage(await saveSettings(patch));
}
