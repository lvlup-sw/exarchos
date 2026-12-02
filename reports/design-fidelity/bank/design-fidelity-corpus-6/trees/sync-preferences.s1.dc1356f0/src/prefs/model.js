/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Returns the interval of a form with sync on. It throws a RangeError for any other value. */
function parseInterval(raw) {
  const match = SYNC_INTERVALS.find((entry) => String(entry.value) === String(raw));
  if (match === undefined) {
    throw new RangeError(`interval must be one of ${SYNC_INTERVALS.map((entry) => entry.value).join(', ')}`);
  }
  return match.value;
}

/** Turns a submitted form into preferences. A form with sync off has no interval and no Wi-Fi rule. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const base = { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (!syncEnabled) return base;
  return { ...base, interval: parseInterval(form.interval), wifiOnly: form.wifiOnly === 'on' };
}
