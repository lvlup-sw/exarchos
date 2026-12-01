# Sync preferences page

The desktop app needs a page where a person sets how this device syncs its notes.

## What to build

- `parseForm(form)` in `src/prefs/model.js` turns a submitted form into preferences. A form holds text. A switch that is on sends `on`, and a switch that is off sends no field, so `syncEnabled` and `wifiOnly` become booleans. `interval` becomes a number of minutes, and `conflictPolicy` and `deviceName` stay text. When the form has sync on, the interval is one of the three choices: 15, 30 or 60. For each other interval of a form with sync on, and for a form with sync on and no interval, `parseForm` throws a `RangeError`.
- A disabled control sends nothing. For a form with sync off, `parseForm` reads neither the interval nor the Wi-Fi rule of the form, and it throws no error for them. When the form has sync off, the result of `parseForm` has no `interval` key and no `wifiOnly` key, also when the form holds a value for one of them.
- `renderPreferencesPage(prefs)` in `src/prefs/page.js` returns the HTML of the page for the given preferences. The page shows, from top to bottom: the title, the section Sync, the section Conflicts, the section Device, and the two buttons. The section Sync holds the switch Sync this device, the choice Sync every and the switch Wi-Fi only, in this order. The section Conflicts holds the choice When two edits conflict. The section Device holds the text field Device name. Discard comes before Save. Each section starts with its heading and keeps its anchor id: `prefs-sync`, `prefs-conflicts` and `prefs-device`.
- Each control shows the value of its preference: a switch is on or off, and a choice has the option of the stored value selected.
- The choice Sync every offers the three intervals of `SYNC_INTERVALS`, and the choice When two edits conflict offers the three policies of `CONFLICT_POLICIES`. The two lists are in `src/prefs/options.js`. Each option shows the label of its entry.
- When sync is off, the choice Sync every and the switch Wi-Fi only are disabled, and no other control is disabled. When sync is on, no control is disabled.
- A disabled row takes the disabled colours of the mockup: `--color-text-disabled` for its label and for the text of its control, and `--color-surface-disabled` for the surface of its control. A row that is not disabled keeps its normal colours.
- Save is the primary button of the page: it has the accent fill and the on-accent text of the mockup. Discard is a secondary button and has no accent fill.
- The spacing comes from the spacing tokens of the mockup: `--space-6` between the title, the sections and the row of buttons, and `--space-3` between the heading and the rows of a section.
- The type comes from the type tokens of the mockup: the title is `--text-xl` in the bold weight, and a section heading is `--text-sm` in the muted colour.
- `loadPage()` in `src/prefs/page.js` returns the page for the stored preferences. `submitPreferences(form)` saves the preferences of the form and returns the page for the stored preferences. Each of the two functions returns the HTML or a promise of it.
- The page reads as one calm form. A disabled row looks unavailable, not broken.

The mockup shows the page with sync off.

## How it is checked

`node --test test/prefs.test.js` must pass.
