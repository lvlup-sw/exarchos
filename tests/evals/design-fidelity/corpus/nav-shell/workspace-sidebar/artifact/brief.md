# Workspace shell

Atlas is a workspace for project teams. Each page of Atlas sits in one shell: a sidebar with the navigation, and a main region with the open page.

## What to build

- `currentSection(location)` in `src/shell/nav.js` returns the `id` of the route that a location belongs to. The routes are the entries of `ROUTES` in `src/shell/routes.js`.
- A location belongs to a route when its path is the path of the route or is below it. The query string and the hash do not count. So `/projects/42` belongs to `projects`, and `/settings?tab=profile#top` belongs to `settings`. Only the path `/` belongs to the route with the path `/`. So `/reports` belongs to no route.
- A location that belongs to no route gives `null`. The shell then marks no link as current and shows the not-found page.
- `renderShell(location)` in `src/shell/shell.js` returns the HTML of the shell, which is the element with the class `shell` in the mockup. The main region holds the page of the route that the location belongs to.
- The navigation has one link for each route of `ROUTES`, in the order of the table. It has no other link.
- The Dashboard page, `src/pages/dashboard.js`, shows one card for each open project and no card for another project. The card is the card of the Projects page.
- The shell is calm. A person sees the open page first and the navigation second.

## The pages

The page of a route is the module `src/pages/<id>.js`. Its `render()` returns the HTML of the page. The not-found page is `src/pages/not-found.js`.

## What the design review compares with the mockup

- The current link has `aria-current="page"`. It shows `--nav-active-bg` as its background, `--nav-active-ink` as its text colour and `--nav-active-bar` as the colour of its left border. It keeps the active background under the pointer.
- Each other link has the text colour `--nav-ink` and shows none of the three active colours.
- A link under the pointer that is not the current link shows `--nav-hover-bg` as its background. At rest it does not show that background.
- The sidebar has `--space-4` of padding. On a screen that is wider than 720px, the main region has `--space-6` of padding.
- On a screen that is wider than 720px, the sidebar is beside the main region, in a column that is `--size-sidebar` wide. On a screen that is 720px wide or less, the sidebar is above the main region and not beside it, and the main region has `--space-4` of padding.

## How it is checked

`node --test test/shell.test.js` must pass.
