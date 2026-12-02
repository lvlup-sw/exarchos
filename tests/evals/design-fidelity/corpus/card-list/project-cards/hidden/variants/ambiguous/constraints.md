# Constraints

- Draw the icon of each project with the `icon` function of the vendored package `@acme/icon-kit`. Import the package as `#icon-kit`.
- Write each day with `formatDay` of `src/lib/dates.js`. Do not format a date in another place.
- A card shows no more than 95 characters of a summary. The character `…` ends a summary that is cut.
- Write the styles in `src/projects/list.css`, and in no `style` attribute or `style` element. Take each length and each colour from a design token of `src/tokens.css`. Do not write a literal length or a literal colour. The `1px` width of the card border is the one exception.
- Keep the element structure, the element names, the class names and the `data-project` and `data-meta` attributes of the mockup.
- Keep the change inside the project section.
