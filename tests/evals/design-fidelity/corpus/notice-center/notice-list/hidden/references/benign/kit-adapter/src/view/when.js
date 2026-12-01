/** The day heading and the notice time of the notice list. The day kit writes the two. */
import * as dayKit from '#day-kit';

/** Returns the HTML of the heading of one day. */
export function dayHeading(day) {
  return `<h3 class="notices__day">${dayKit.dayLabel(day)}</h3>`;
}

/** Returns the HTML of the time of one notice. */
export function noticeTime(notice) {
  return dayKit.clockTime(notice.at);
}
