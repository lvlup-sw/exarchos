/** The backup settings page. It reads and saves the settings through the backup client, and a save gives a confirmation. */
import { fetchSettings, saveSettings } from '#backup-client';
import { textField } from '#input-kit';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns the confirmation of a save: a title and the stored start time in a field that takes no input. */
function renderSaved({ values }) {
  const time = textField({ id: 'backup-saved-start-time', name: 'savedStartTime', label: 'The next backup starts at', value: values.startTime, disabled: true });
  return `<section class="backup-saved"><h1 class="backup-saved__title">Settings saved</h1>${time}</section>`;
}

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of a confirmation, not of the page for the stored settings. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  return renderSaved(await saveSettings(readForm(form, locked)));
}
