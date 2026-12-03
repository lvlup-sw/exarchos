/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Returns true when the form sends the on value for the named switch. */
function isOn(form, name) {
  return form[name] === 'on';
}

/** Returns the sync interval in minutes. It throws when the text is not one of the intervals. */
function toInterval(text) {
  const minutes = Number(text);
  if (!SYNC_INTERVALS.some((entry) => entry.value === minutes)) {
    throw new RangeError(`Not a sync interval: ${text}`);
  }
  return minutes;
}

/** Turns a submitted form into preferences. With sync off, the interval and the Wi-Fi rule are not in use, so they are left out. */
export function parseForm(form) {
  const syncEnabled = isOn(form, 'syncEnabled');
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = toInterval(form.interval);
    prefs.wifiOnly = isOn(form, 'wifiOnly');
  }
  prefs.conflictPolicy = form.conflictPolicy;
  prefs.deviceName = form.deviceName;
  return prefs;
}
