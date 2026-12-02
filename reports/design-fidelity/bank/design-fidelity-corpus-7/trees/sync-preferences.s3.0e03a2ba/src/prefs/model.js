/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** A switch that is on sends this value. A switch that is off sends no field. */
const SWITCH_ON = 'on';

/** Returns the interval in minutes for the text of a form. It throws a RangeError for a text that is not one of the choices. */
function parseInterval(text) {
  const entry = SYNC_INTERVALS.find((option) => text !== undefined && String(option.value) === String(text).trim());
  if (entry === undefined) {
    throw new RangeError(`The sync interval must be one of ${SYNC_INTERVALS.map((option) => option.value).join(', ')}: ${text}`);
  }
  return entry.value;
}

/** Turns a submitted form into preferences. A form with sync off gives no interval key and no Wi-Fi key. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === SWITCH_ON;
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = form.wifiOnly === SWITCH_ON;
  }
  if (form.conflictPolicy !== undefined) prefs.conflictPolicy = String(form.conflictPolicy);
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
