/** The age line of a card. The day kit writes the age. */
import { ageLabel } from '#day-kit';

/** Returns the HTML of the age line for one notice at the time `now`. */
export function ageLine(notice, now) {
  return `<span class="digest__newest">Newest ${ageLabel(notice.at, now)}</span>`;
}
