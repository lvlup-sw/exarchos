/** The backup settings page. It reads and saves the settings with the backup client. */
import { fetchSettings, saveSettings } from '#backup-client';
import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form and returns a promise of the page for the stored settings. A bad start time shows the page again with an error and saves nothing. */
export async function submitSettings(form) {
  const { values, locked } = await fetchSettings();
  let patch;
  try {
    patch = readForm(form, locked);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    const typed = { ...values, startTime: form.startTime };
    return renderBackupPage({ values: typed, locked, errors: { startTime: 'Enter the start time as a 24-hour time, such as 07:30.' } });
  }
  return renderBackupPage(await saveSettings(patch));
}
