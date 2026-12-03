/** The backup settings page. The client holds the settings and the locked keys. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm, readScheduleForm } from './model.js';
import { renderBackupPage, renderSchedulePanel } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form and returns a promise of the page for the stored settings. An invalid form rejects with a RangeError and saves nothing. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  await saveSettings(readForm(form, locked));
  return loadPage();
}

/** Returns a promise of the schedule panel for the stored settings. */
export async function loadSchedulePanel() {
  return renderSchedulePanel(await fetchSettings());
}

/** Saves the frequency and the start time of a submitted panel and returns a promise of the panel for the stored settings. An invalid form rejects with a RangeError and saves nothing. */
export async function submitSchedule(form) {
  const { locked } = await fetchSettings();
  await saveSettings(readScheduleForm(form, locked));
  return loadSchedulePanel();
}
