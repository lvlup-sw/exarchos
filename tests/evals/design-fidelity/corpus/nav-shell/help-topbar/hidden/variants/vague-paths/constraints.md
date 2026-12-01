# Constraints

- Find the trail of a path with the `findTrail` function of the vendored package `@acme/wayfinder`. Write each tab with its `tab` function and each crumb with its `crumb` function. Import the package as `#wayfinder`. Do not walk the sitemap, and do not write a tab or a crumb by hand.
- A screen module under `src/screens/` does not import another screen module, directly or through another module. Two screens can share code through a module of `src/shared/`.
- Keep the landmarks of the mockup. The children of the shell are, in this order: the `header` with the class `topbar`, the breadcrumb `nav` with the class `trail`, the `main` element with the class `app__main` and the id `content`, and the `footer` with the class `app__footer`. The tabs are in a `nav` element with the class `topbar__tabs`, inside the header. The shell has these two `nav` elements and no other. The `nav` of the tabs has `aria-label="Sections"`, and the breadcrumb `nav` has `aria-label="Breadcrumb"`. The crumbs are the items of an `ol` element that is a child of the breadcrumb `nav`.
- The page loads `src/tokens.css` and then `src/app/shell.css`, and no other stylesheet. Use the design tokens of `src/tokens.css` for each length and each colour of the shell styles. Do not write a literal length or a literal colour.
- Change files under `src/app/`, `src/screens/` and `src/shared/` only.
