/** The preferences rules of the page. A submitted form holds text, and the preferences hold typed values. */
import { SYNC_INTERVALS } from './options.js';

/** The text that a switch sends when it is on. A switch that is off sends no field. */
const SWITCH_ON = 'on';

/** The form fields that stay text in the preferences. */
const TEXT_FIELDS = ['conflictPolicy', 'deviceName'];

/** Returns true when the form itself holds the field. An inherited key is no field. */
function holds(form, name) {
  return Object.hasOwn(form, name);
}

/** Returns true when the form holds the switch and the switch is on. */
function isOn(form, name) {
  return holds(form, name) && form[name] === SWITCH_ON;
}

/** Returns the interval of the form in minutes. It throws a `RangeError` for each value that is no offered interval. */
function parseInterval(form) {
  const text = holds(form, 'interval') ? form.interval : undefined;
  const readable = typeof text === 'string' || typeof text === 'number';
  const choice = readable ? SYNC_INTERVALS.find((entry) => String(entry.value) === String(text).trim()) : undefined;
  if (choice === undefined) {
    const offered = SYNC_INTERVALS.map((entry) => entry.value).join(', ');
    throw new RangeError(`The interval must be one of ${offered} minutes. The form holds: ${String(text)}`);
  }
  return choice.value;
}

/**
 * Turns a submitted form into preferences.
 * A form with sync off gives no `interval` key and no `wifiOnly` key, because a disabled control sends nothing.
 * The stored values of the two keys then stay as they are.
 */
export function parseForm(form) {
  const prefs = { syncEnabled: isOn(form, 'syncEnabled') };
  if (prefs.syncEnabled) {
    prefs.interval = parseInterval(form);
    prefs.wifiOnly = isOn(form, 'wifiOnly');
  }
  for (const name of TEXT_FIELDS) {
    if (holds(form, name)) prefs[name] = String(form[name]);
  }
  return prefs;
}
