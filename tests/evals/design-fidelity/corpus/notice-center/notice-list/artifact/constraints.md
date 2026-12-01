# Constraints

- Write the heading of each day with `dayLabel` and the time of each notice with `clockTime` of the vendored package `@acme/day-kit`. Import the package as `#day-kit`. Do not format a day or a time by hand.
- The view layer is `src/view/`. It gets the notices from `listNotices()` of the inbox layer, `src/inbox/`. No module of `src/view/` imports the storage layer, `src/storage/`.
- Take the severity colours and the unread colour from their design tokens of `src/tokens.css`. Do not write their values in the list styles.
- Keep the element structure, the class names and the `data-day`, `data-notice`, `data-severity` and `data-unread` attributes of the mockup.
- Change files under `src/view/` only.
