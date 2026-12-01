# Severity digest

The notice center needs a digest panel for the open notices of one workspace. The panel has one card for each severity level.

The console page loads two stylesheets: `src/tokens.css` and then `src/view/digest.css`.

## What to build

- `renderDigest(now)` in `src/view/digest.js` returns the HTML of the panel at the time `now`, an ISO date-time. The mockup shows the panel for the stored notices at `2026-03-09T16:00:00Z`. The rules of the look are in this file and in the constraints. Each other detail of the mockup, such as its spacing, is a guide.
- `groupBySeverity(notices)` returns one group for each severity level, in the order `critical`, `warning`, `info`. A group is `{ severity, notices }`, with the newest notice first. A level with no notice still has its group, with an empty list. The function does not change its argument.
- The panel has one card for each group, in the order of the groups.
- `countLabel(count)` returns the text of the count of a card. A count up to 99 gives the number, such as `42`. A count above 99 gives `99+`.
- A card shows the count of the notices of its group and the age of the newest notice of the group.
- The count of a card has the background colour of its level: `--sev-critical`, `--sev-warning` or `--sev-info`.
- At a viewport of 720px or wider, the count is in the type size `--text-xl`. Below 720px it is in `--text-lg`.
- An operator reads the state of the workspace in one look, and the critical count stands out.

## How it is checked

`node --test test/digest.test.js` must pass.
