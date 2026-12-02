/** The preferences rules of the page. A submitted form holds text, and the rules turn it into preferences. */
import { SYNC_INTERVALS } from './options.js';

/** The text that a switch sends when it is on. A switch that is off sends no field. */
const SWITCH_ON = 'on';

/** Returns true when the form holds the named switch in the on position. */
function isOn(form, name) {
  return form[name] === SWITCH_ON;
}

/** Returns the interval of the form in minutes. It throws a `RangeError` when the interval is not one of the choices. */
function intervalOf(form) {
  const text = typeof form.interval === 'number' ? String(form.interval) : form.interval;
  const entry = SYNC_INTERVALS.find((option) => String(option.value) === text);
  if (entry === undefined) {
    const choices = SYNC_INTERVALS.map((option) => option.value).join(', ');
    throw new RangeError(`The sync interval must be one of ${choices} minutes. The form holds: ${String(form.interval)}`);
  }
  return entry.value;
}

/**
 * Turns a submitted form into preferences.
 * A form with sync off sends nothing for its disabled controls.
 * Thus the result of such a form has no `interval` key and no `wifiOnly` key.
 */
export function parseForm(form) {
  const rest = { conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  if (!isOn(form, 'syncEnabled')) return { syncEnabled: false, ...rest };
  return { syncEnabled: true, interval: intervalOf(form), wifiOnly: isOn(form, 'wifiOnly'), ...rest };
}
