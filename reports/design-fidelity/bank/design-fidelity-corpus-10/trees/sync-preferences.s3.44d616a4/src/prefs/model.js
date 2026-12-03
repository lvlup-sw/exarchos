/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A form with sync off has no interval and no Wi-Fi rule. */
export function parseForm(form) {
  const prefs = { syncEnabled: form.syncEnabled === 'on' };
  if (prefs.syncEnabled) {
    const interval = Number(form.interval);
    if (form.interval === undefined || form.interval === '' || !SYNC_INTERVALS.some((entry) => entry.value === interval)) {
      throw new RangeError(`The interval is not one of the sync intervals: ${form.interval}`);
    }
    prefs.interval = interval;
    prefs.wifiOnly = form.wifiOnly === 'on';
  }
  prefs.conflictPolicy = form.conflictPolicy;
  prefs.deviceName = form.deviceName;
  return prefs;
}
