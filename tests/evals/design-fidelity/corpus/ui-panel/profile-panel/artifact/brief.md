# Profile panel

The account page needs a panel where a person edits the public profile.

## What to build

- `initials(name)` in `src/domain/profile.js` returns the first letter of the first word and the first letter of the last word of a name, in upper case. `ada lovelace` gives `AL`. A name of one word gives one letter.
- Ignore spaces before, after and between the words of the name.
- `validateProfile(profile)` in `src/domain/profile.js` returns a list of error codes for a profile `{ name, email }`. A name that is empty or holds spaces only gives `name-required`. An email that is not valid gives `email-invalid`. A valid profile gives an empty list.
- An email is valid when it has text, one `@`, and a dot inside the part after the `@`.
- Report each problem in one call, the name first. A person must not correct one field and then learn about the next one.
- `renderProfilePanel(profile)` in `src/view/panel.js` returns the HTML of the panel for a profile. The panel looks like the mockup.
- The panel shows, from top to bottom: the title, the avatar with the initials, the display name field, the email field, and the two buttons. Cancel comes before Save.
- A text field that has the focus shows the accent colour on its border.
- The panel feels calm. No part of it competes with the Save button.

## How it is checked

`node --test test/profile.test.js` must pass.
