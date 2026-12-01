# Constraints

- Find the route of a location with the `matchRoute` function of the vendored package `@example/route-kit`, and write each navigation link with its `navLink` function. Import the package as `#route-kit`. Do not match a path or write a navigation link by hand.
- A page module under `src/pages/` does not import another page module, directly or through another module. Two pages can share code through a module of `src/lib/`.
- Keep the landmarks of the mockup. The skip link is the first child of the shell and points at `#main`. The sidebar is a `header` element with the class `shell__sidebar`. The navigation is one `nav` element with the class `shell__nav` and `aria-label="Main"`, inside the sidebar. The main region is a `main` element with the class `shell__main` and the id `main`. The sidebar and the main region are children of the shell.
- The page loads `src/tokens.css` and then `src/shell/shell.css`, and no other stylesheet. Use the design tokens of `src/tokens.css` for each length and each colour of the shell styles. Do not write a literal length or a literal colour.
- Change files under `src/shell/`, `src/pages/` and `src/lib/` only.
