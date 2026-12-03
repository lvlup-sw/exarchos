/** The backup settings page. It reads and saves the settings through the backup client. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form, without the locked ones, and returns a promise of the page for the stored settings. An invalid start time rejects the promise and saves nothing. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  const stored = await saveSettings(readForm(form, locked));
  return renderBackupPage(stored);
}
