/** The backup settings page. It reads and saves the settings through the backup client. */
import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. The client loads at the first call. */
export async function loadPage() {
  const { fetchSettings } = await import('#backup-client');
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const { fetchSettings, saveSettings } = await import('#backup-client');
  const current = await fetchSettings();
  await saveSettings(readForm(form, current.locked));
  return loadPage();
}
