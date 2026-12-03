/** The rules of the backup settings form. */

/** A 24-hour time with two-digit hours and minutes. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isOpen = (key) => !locked.includes(key);
  const settings = {};
  if (isOpen('destination')) settings.destination = form.destination;
  if (isOpen('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (isOpen('frequency')) settings.frequency = form.frequency;
  if (isOpen('startTime')) {
    if (typeof form.startTime !== 'string' || !TIME.test(form.startTime)) {
      throw new RangeError(`Start time is not a 24-hour time: ${String(form.startTime)}`);
    }
    settings.startTime = form.startTime;
  }
  if (isOpen('keepCopies')) settings.keepCopies = Number(form.keepCopies);
  return settings;
}
