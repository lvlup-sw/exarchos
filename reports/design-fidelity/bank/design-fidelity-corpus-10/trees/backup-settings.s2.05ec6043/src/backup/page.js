/** The backup settings page. */
import { fetchSettings, saveSettings } from '#backup-client';
import { readForm, readScheduleForm } from './model.js';
import { renderBackupPage, renderSchedulePanel } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form and returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  return renderBackupPage(await saveSettings(readForm(form, locked)));
}

/** Returns a promise of the schedule panel for the stored settings. */
export async function loadSchedulePanel() {
  return renderSchedulePanel(await fetchSettings());
}

/** Saves the frequency and start time of a submitted panel form and returns a promise of the panel. */
export async function submitSchedule(form) {
  const { locked } = await fetchSettings();
  return renderSchedulePanel(await saveSettings(readScheduleForm(form, locked)));
}
