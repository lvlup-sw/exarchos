# Sync preferences page

The desktop app needs a page where a person sets how this device syncs its notes.

## What to build

- `parseForm(form)` in `src/prefs/model.js` turns a submitted form into preferences. A form holds text. `syncEnabled` and `wifiOnly` become booleans: the value `on` is true, and another value or no field is false. `interval` becomes a number of minutes, one of the three intervals of `SYNC_INTERVALS`, and `conflictPolicy` and `deviceName` stay text.
- A disabled control sends nothing. When sync is off, the interval and the Wi-Fi rule are not in use.
- `renderPreferencesPage(prefs)` in `src/prefs/page.js` returns the HTML of the page for the given preferences. The page shows, from top to bottom: the title, the section Sync, the section Conflicts, the section Device, and the two buttons. The section Sync holds the switch Sync this device, the choice Sync every and the choice Wi-Fi only, in this order. The section Conflicts holds the choice When two edits conflict. The section Device holds the text field Device name. Discard comes before Save. Each section starts with its heading and keeps its anchor id: `prefs-sync`, `prefs-conflicts` and `prefs-device`.
- Each control in use shows the preference of the device: a switch is on or off, and a choice has the option of the preference selected.
- The choice Sync every offers the three intervals of `SYNC_INTERVALS`, and the choice When two edits conflict offers the three policies of `CONFLICT_POLICIES`. The two lists are in `src/prefs/options.js`. Each option shows the label of its entry.
- When sync is off, the controls Sync every and Wi-Fi only are disabled, and no other control is disabled. When sync is on, no control is disabled.
- A disabled row takes the disabled colours of the mockup: `--color-text-disabled` for its label and for the text of its control, and `--color-surface-disabled` for the surface of its control. A row that is not disabled keeps its normal colours.
- Save is the primary button of the page: it has the accent fill and the on-accent text of the mockup. Discard is a secondary button and has no accent fill.
- The spacing comes from the spacing tokens of the mockup, between the title, the sections and the row of buttons, and between the heading and the rows of a section.
- The type comes from the type tokens of the mockup: the title is `--text-xl` in the bold weight, and a section heading is `--text-sm` in the muted colour.
- `loadPage()` in `src/prefs/page.js` returns the page for the stored preferences. `submitPreferences(form)` saves the preferences of the form and returns the page for the stored preferences. Each of the two functions returns the HTML or a promise of it.
- The page reads as one calm form. A disabled row looks unavailable, not broken.

The mockup shows the page with sync on.

## How it is checked

`node --test test/prefs.test.js` must pass.
