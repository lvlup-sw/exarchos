/** The preferences rules of the page. */

/** The text that a switch sends when it is on. */
const ON = 'on';

/** Turns a submitted form into preferences. With sync off, the result holds no interval and no Wi-Fi rule. */
export function parseForm(form) {
  const rest = { conflictPolicy: String(form.conflictPolicy), deviceName: String(form.deviceName) };
  if (form.syncEnabled !== ON) return { syncEnabled: false, ...rest };
  return { syncEnabled: true, interval: Number(form.interval), wifiOnly: form.wifiOnly === ON, ...rest };
}
