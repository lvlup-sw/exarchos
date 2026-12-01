/** The backup settings page. It reads and saves the settings through the backup client. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of the page for the settings of the form. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  await saveSettings(readForm(form, locked));
  return renderBackupPage({ values: readForm(form, []), locked });
}
