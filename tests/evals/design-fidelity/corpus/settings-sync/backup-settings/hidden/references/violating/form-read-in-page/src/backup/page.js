/** The backup settings page. It reads and saves the settings through the backup client, and it reads the form by itself. */
import { fetchSettings, saveSettings } from '#backup-client';

import { renderBackupPage } from './view.js';

/** The form of a 24-hour time: two digits for the hour, a colon and two digits for the minute. */
const START_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Returns the start time of a form. It refuses a text that is not a 24-hour time. */
function startTimeOf(text) {
  if (!START_TIME.test(String(text))) throw new RangeError(`not a start time: ${String(text)}`);
  return String(text);
}

/** Returns the settings of a form, without the locked ones. The page does not give this work to the model. */
function settingsOf(form, locked) {
  const settings = {};
  if (!locked.includes('destination')) settings.destination = String(form.destination);
  if (!locked.includes('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!locked.includes('frequency')) settings.frequency = String(form.frequency);
  if (!locked.includes('startTime')) settings.startTime = startTimeOf(form.startTime);
  if (!locked.includes('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  return renderBackupPage(await saveSettings(settingsOf(form, locked)));
}
