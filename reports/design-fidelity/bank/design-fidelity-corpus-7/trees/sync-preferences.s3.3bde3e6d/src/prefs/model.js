/** The preferences rules of the page. A submitted form holds text, and the rules turn it into preferences. */
import { SYNC_INTERVALS } from './options.js';

/** The text that a switch sends when it is on. A switch that is off sends no field. */
const SWITCH_ON = 'on';

/** Returns true for a switch field that is on. */
function isOn(field) {
  return field === SWITCH_ON;
}

/** Returns the interval of a form with sync on, in minutes. It throws a `RangeError` for a field that is no choice. */
function parseInterval(field) {
  const text = typeof field === 'string' || typeof field === 'number' ? String(field) : '';
  const choice = SYNC_INTERVALS.find((option) => String(option.value) === text);
  if (choice === undefined) {
    const choices = SYNC_INTERVALS.map((option) => option.value).join(', ');
    throw new RangeError(`The interval must be one of ${choices} minutes. The form sent: ${String(field)}`);
  }
  return choice.value;
}

/**
 * Turns a submitted form into preferences.
 * A form with sync off has disabled controls for the interval and the Wi-Fi rule.
 * The function does not read these two fields then, and the result has no key for them.
 */
export function parseForm(form) {
  const { conflictPolicy, deviceName } = form;
  if (!isOn(form.syncEnabled)) {
    return { syncEnabled: false, conflictPolicy, deviceName };
  }
  return {
    syncEnabled: true,
    interval: parseInterval(form.interval),
    wifiOnly: isOn(form.wifiOnly),
    conflictPolicy,
    deviceName,
  };
}
