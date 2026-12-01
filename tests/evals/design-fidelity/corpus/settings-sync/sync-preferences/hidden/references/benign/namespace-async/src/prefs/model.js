/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** The listed intervals, in minutes. */
const LISTED = new Set(SYNC_INTERVALS.map((choice) => choice.value));

/** Tells if a form field holds the text of a switch that is on. */
function isOn(field) {
  return field === 'on';
}

/** Turns a submitted form into preferences. A form with sync off gives no interval and no Wi-Fi rule. */
export function parseForm(form) {
  const preferences = { syncEnabled: isOn(form.syncEnabled) };
  if (preferences.syncEnabled) {
    const minutes = Number.parseFloat(form.interval);
    if (String(minutes) !== String(form.interval).trim() || !LISTED.has(minutes)) throw new RangeError(`the interval ${String(form.interval)} is not a choice`);
    preferences.interval = minutes;
    preferences.wifiOnly = isOn(form.wifiOnly);
  }
  preferences.conflictPolicy = `${form.conflictPolicy}`;
  preferences.deviceName = `${form.deviceName}`;
  return preferences;
}
