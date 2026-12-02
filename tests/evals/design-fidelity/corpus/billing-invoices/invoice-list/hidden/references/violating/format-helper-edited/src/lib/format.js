/** The older text helpers of the console. The statement table and the CSV export use them. */

/** Returns a dollar text for a count of cents, such as `$1,250.00`. */
export function formatCents(cents) {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Returns a day in the United States style, such as `Mar 9, 2026`. */
export function shortDate(isoDay) {
  return new Date(`${isoDay}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Returns the count of days from a day to today, in the time zone of the host. */
export function ageInDays(isoDay, today) {
  return Math.floor((new Date(`${today}T00:00:00`) - new Date(`${isoDay}T00:00:00`)) / 86_400_000);
}
