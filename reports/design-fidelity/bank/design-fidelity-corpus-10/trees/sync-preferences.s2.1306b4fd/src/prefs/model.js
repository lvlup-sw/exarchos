/** The preferences rules of the page. A submitted form turns into the preferences that the client stores. */
import { SYNC_INTERVALS } from './options.js';

/** The minutes of each sync interval, in the order of the list. */
const INTERVAL_MINUTES = SYNC_INTERVALS.map((entry) => entry.value);

/** Returns the interval of a submitted form as a number of minutes. It throws when the value is not one of the intervals. */
function readInterval(text) {
  const minutes = Number(text);
  if (!INTERVAL_MINUTES.includes(minutes)) throw new RangeError(`Unknown sync interval: ${text}`);
  return minutes;
}

/** Turns a submitted form into preferences. A disabled control sends nothing, so with sync off the interval and the Wi-Fi rule are left out. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const conflictPolicy = form.conflictPolicy;
  const deviceName = form.deviceName;
  if (!syncEnabled) return { syncEnabled, conflictPolicy, deviceName };
  return { syncEnabled, interval: readInterval(form.interval), wifiOnly: form.wifiOnly === 'on', conflictPolicy, deviceName };
}
