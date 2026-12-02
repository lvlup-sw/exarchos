/** The preferences rules of the page. A disabled control sends nothing, so a form with sync off has no interval and no Wi-Fi rule. */
import { SYNC_INTERVALS } from './options.js';

/** Returns true when a switch of the form is on. A switch that is off sends no field. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval in minutes. It throws a RangeError for a missing value or a value that is not one of the choices. */
function parseInterval(raw) {
  const match = SYNC_INTERVALS.find((option) => raw !== undefined && String(option.value) === String(raw));
  if (match === undefined) {
    throw new RangeError(`The sync interval must be one of ${SYNC_INTERVALS.map((option) => option.value).join(', ')}: ${raw}`);
  }
  return match.value;
}

/** Turns a submitted form into preferences. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  if (!syncEnabled) {
    return { syncEnabled, conflictPolicy: form.conflictPolicy, deviceName: form.deviceName };
  }
  return {
    syncEnabled,
    interval: parseInterval(form.interval),
    wifiOnly: isOn(form.wifiOnly),
    conflictPolicy: form.conflictPolicy,
    deviceName: form.deviceName,
  };
}
