/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Returns true when a switch field of the form is on. A switch that is off sends no field. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval of the form in minutes. It throws a RangeError for a missing or unknown interval. */
function parseInterval(value) {
  if (value === undefined || value === null) throw new RangeError('The form has sync on and no interval');
  const text = String(value).trim();
  const entry = SYNC_INTERVALS.find((option) => String(option.value) === text);
  if (!entry) throw new RangeError(`The interval ${text} is not one of ${SYNC_INTERVALS.map((option) => option.value).join(', ')}`);
  return entry.value;
}

/** Turns a submitted form into preferences. A form with sync off gives no interval key and no wifiOnly key. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  if (form.conflictPolicy !== undefined) prefs.conflictPolicy = String(form.conflictPolicy);
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
