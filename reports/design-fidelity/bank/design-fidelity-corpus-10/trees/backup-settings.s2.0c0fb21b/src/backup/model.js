/** The rules of the backup settings form. Each locked key is left out of the result, so the organisation decides it. */

/** Matches a 24-hour time such as `07:30`. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const settings = {};
  if (!locked.includes('destination') && 'destination' in form) settings.destination = form.destination;
  if (!locked.includes('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!locked.includes('frequency') && 'frequency' in form) settings.frequency = form.frequency;
  if (!locked.includes('startTime')) {
    if (!START_TIME.test(String(form.startTime))) throw new RangeError(`Not a 24-hour start time: ${form.startTime}`);
    settings.startTime = form.startTime;
  }
  if (!locked.includes('keepCopies') && 'keepCopies' in form) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
