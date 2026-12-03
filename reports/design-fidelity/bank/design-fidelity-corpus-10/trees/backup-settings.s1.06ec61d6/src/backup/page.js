/** The backup settings page. It reads and saves the settings with the backup client. */
import { fetchSettings, saveSettings } from '#backup-client';
import { readForm } from './model.js';
import { renderBackupPage, renderSchedulePanel } from './view.js';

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

/** Returns a promise of the schedule panel for the stored settings. */
export async function loadSchedulePanel() {
  return renderSchedulePanel(await fetchSettings());
}

/** Saves the frequency and the start time of a submitted panel form and returns a promise of the panel for the stored settings. A bad start time shows the panel again with an error and saves nothing. */
export async function submitSchedule(form) {
  const { values, locked } = await fetchSettings();
  let patch;
  try {
    patch = readForm(form, locked);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    const typed = { ...values, startTime: form.startTime };
    return renderSchedulePanel({ values: typed, locked, errors: { startTime: 'Enter the start time as a 24-hour time, such as 07:30.' } });
  }
  const schedule = {
    ...(patch.frequency !== undefined && { frequency: patch.frequency }),
    ...(patch.startTime !== undefined && { startTime: patch.startTime }),
  };
  return renderSchedulePanel(await saveSettings(schedule));
}
