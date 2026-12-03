/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. Sync on needs a valid interval. Sync off leaves out the interval and the Wi-Fi rule. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const prefs = { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (!syncEnabled) return prefs;
  const interval = Number(form.interval);
  if (form.interval === undefined || form.interval === '' || !SYNC_INTERVALS.some((entry) => entry.value === interval)) {
    throw new RangeError(`Invalid sync interval: ${form.interval}`);
  }
  return { ...prefs, interval, wifiOnly: form.wifiOnly === 'on' };
}
