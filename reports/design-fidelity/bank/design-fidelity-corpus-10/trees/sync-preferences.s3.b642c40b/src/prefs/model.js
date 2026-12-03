/** The preferences rules of the page. A submitted form becomes the preferences of one device. */
import { SYNC_INTERVALS } from './options.js';

/** Returns the interval in minutes. It throws a RangeError when the text is not one of the intervals. */
function intervalOf(text) {
  const minutes = Number(text);
  if (!SYNC_INTERVALS.some((entry) => entry.value === minutes)) {
    const allowed = SYNC_INTERVALS.map((entry) => entry.value).join(', ');
    throw new RangeError(`sync interval must be one of ${allowed} minutes, got ${text}`);
  }
  return minutes;
}

/** Turns a submitted form into preferences. A switch sends `on` when it is on, and sends nothing when it is off. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const preferences = { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (!syncEnabled) return preferences;
  return { ...preferences, interval: intervalOf(form.interval), wifiOnly: form.wifiOnly === 'on' };
}
