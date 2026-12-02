/** The backup settings page. It reads and saves through the backup client and keeps no copy of the settings. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  const { values, locked } = await fetchSettings();
  return renderBackupPage({ values, locked });
}

/**
 * Saves the settings of a submitted form and returns a promise of the page for the stored settings.
 * The saved patch has no locked key. A form with a bad start time rejects with a `RangeError` and saves nothing.
 */
export async function submitSettings(form) {
  const current = await fetchSettings();
  const { values, locked } = await saveSettings(readForm(form, current.locked));
  return renderBackupPage({ values, locked });
}
