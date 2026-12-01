# Constraints

- Write the age on each card with `ageLabel` of the vendored package `@acme/day-kit`. Import the package as `#day-kit`. Do not compute or format an age by hand.
- The view layer is `src/view/`. It gets the notices from `openNotices()` of the inbox layer, `src/inbox/`. No module of `src/view/` imports the storage layer, `src/storage/`.
- Take the severity colours and the two type sizes of the count from their design tokens of `src/tokens.css`. Do not write their values in the panel styles.
- Keep the element structure, the class names and the `data-severity` attributes of the mockup.
- Change files under `src/view/` only.
