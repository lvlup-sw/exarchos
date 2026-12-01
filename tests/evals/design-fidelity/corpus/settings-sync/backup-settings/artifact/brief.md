# Backup settings page

The backup app needs a page where a person sets where and when this device makes a backup. An organisation can lock a setting for each of its devices.

## What to build

- `readForm(form, locked)` in `src/backup/model.js` turns a submitted form into settings. A form holds text. `destination`, `frequency` and `startTime` stay text, and `keepCopies` becomes a number. `encrypt` becomes a boolean: a switch that is on sends `on`, and a switch that is off sends no field. The start time is a 24-hour time such as `07:30`: two digits for the hour, from 00 to 23, a colon, and two digits for the minute, from 00 to 59. For each other start time of a form whose start time is not locked, `readForm` throws a `RangeError`.
- `locked` lists the keys of the settings that the organisation locks. A locked setting never changes: the result of `readForm` has no key of `locked`, also when the form holds a value for that key. `readForm` does not read the form value of a locked key, and it throws no error for that value.
- `renderBackupPage(state)` in `src/backup/view.js` returns the HTML of the page for a state `{ values, locked }`. The page shows, from top to bottom: the title, the section Destination, the section Schedule, the section Retention, and the two buttons. The section Destination holds the choice Back up to and the switch Encrypt backups, in this order. The section Schedule holds the segmented control Frequency and the text field Start time, in this order. The section Retention holds the choice Copies to keep. Revert comes before Save changes. Each section starts with its heading and keeps its anchor id: `section-destination`, `section-schedule` and `section-retention`.
- Each control shows the value of its setting: the switch is on or off, and a choice or the segmented control has the option of the stored value selected.
- The choice Back up to offers the four destinations of `DESTINATIONS`, the segmented control Frequency offers the three frequencies of `FREQUENCIES`, and the choice Copies to keep offers the three counts of `COPY_COUNTS`. The three lists are in `src/backup/choices.js`. Each option of a choice shows the label of its entry.
- The control of a locked setting is disabled. No other control is disabled.
- A locked row shows the hint `Set by your organisation` below its control, as small muted text: `--text-sm` in `--color-text-muted`. A row that is not locked shows no hint.
- A disabled row takes the disabled colours of the mockup: `--color-text-disabled` for its label, `--color-surface-disabled` for the surface of its control and `--color-border-disabled` for the border of its control. A row that is not disabled keeps its normal colours.
- Save changes is the primary button of the page: it has the accent fill and the on-accent text of the mockup. Revert is a secondary button and has no accent fill.
- The spacing comes from the spacing tokens of the mockup: `--space-4` between the title, the sections and the row of buttons, `--space-4` for the padding of a section, and `--space-3` between the heading and the rows of a section.
- The type comes from the type tokens of the mockup: the title is `--text-xl` in the bold weight, and a section heading is in the bold weight.
- `loadPage()` in `src/backup/page.js` returns a promise of the page for the stored settings. `submitSettings(form)` saves the settings of the form, without the locked ones, and returns a promise of the page for the stored settings.
- The page is plain and orderly. A locked row reads as a decision of the organisation, not as an error.

The mockup shows the page of a device whose organisation locks the destination and the encryption.

## How it is checked

`node --test test/backup.test.js` must pass.
