/** The backup settings page. It reads and saves the settings through the backup client, which is the only store of them. */
import { fetchSettings, saveSettings } from '#backup-client';
import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  const { values, locked } = await fetchSettings();
  return renderBackupPage({ values, locked });
}

/** Saves the settings of a submitted form and returns a promise of the page for the stored settings. The locked keys are not saved. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  await saveSettings(readForm(form, locked));
  return loadPage();
}
