/** The rules of the backup settings form. They turn a submitted form into settings. */

/** A 24-hour start time: two hour digits from 00 to 23, a colon and two minute digits from 00 to 59. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks, and a locked key is never read or checked. */
export function readForm(form, locked) {
  const fields = typeof FormData !== 'undefined' && form instanceof FormData ? Object.fromEntries(form.entries()) : form;
  const settings = {};
  if (!locked.includes('destination')) settings.destination = fields.destination;
  if (!locked.includes('encrypt')) settings.encrypt = fields.encrypt === 'on';
  if (!locked.includes('frequency')) settings.frequency = fields.frequency;
  if (!locked.includes('startTime')) {
    if (!START_TIME.test(String(fields.startTime))) {
      throw new RangeError(`startTime must be a 24-hour time as HH:MM, got ${JSON.stringify(fields.startTime)}`);
    }
    settings.startTime = fields.startTime;
  }
  if (!locked.includes('keepCopies')) settings.keepCopies = Number(fields.keepCopies);
  return settings;
}
