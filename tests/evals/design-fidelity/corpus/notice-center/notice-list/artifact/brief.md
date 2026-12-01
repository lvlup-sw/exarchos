# Notice list

The admin console needs a list of the open notices of one workspace. Each notice has a severity level.

The console page loads two stylesheets: `src/tokens.css` and then `src/view/notice-list.css`.

## What to build

- `renderNoticeList()` in `src/view/notice-list.js` returns the HTML of the list. The mockup shows the list for the stored notices. The rules of the look are in this file and in the constraints. Each other detail of the mockup, such as its spacing and its type sizes, is a guide.
- The list has one group for each day with a notice. The newest day is first, and in a group the newest notice is first.
- `groupByDay(notices)` returns the groups of a list of notices as `{ day, notices }` objects. `day` is the UTC day of the notices of the group, such as `2026-03-09`. A time with an offset counts on its UTC day: `2026-03-09T23:30:00-02:00` is on `2026-03-10`.
- `groupByDay` takes a list in any order and returns the newest day first and, in a group, the newest notice first. It does not change the list.
- `severityOf(value)` returns the severity level of a stored value. The levels are `info`, `warning` and `critical`. Each other value, and a missing value, gives `info`.
- The left border of a notice has the colour of its level: `--sev-info`, `--sev-warning` or `--sev-critical`.
- A notice that is not read has the background colour `--surface-unread`. A read notice does not have it.
- An operator sees at a glance which notices are critical.

## How it is checked

`node --test test/notice-list.test.js` must pass.
