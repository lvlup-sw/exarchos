# Help centre shell

Beacon Help is the help centre of the Beacon product. Each screen sits in one shell: a top bar with a tab for each section, a breadcrumb trail, and a main region with the open screen.

## What to build

- `trailLabels(path)` in `src/app/trail.js` returns the labels of the trail of a path, from the root of `SITEMAP` to the page of the path. `SITEMAP` is the tree in `src/app/sitemap.js`. So `/guides/install` gives `Help`, `Guides`, `Install`.
- A path can hold upper-case letters and can end with a slash. The shell reads it in lower case with no slash at its end, so `/Guides/Install/` is the page `/guides/install`.
- A path with no screen shows the not-found screen. Its trail ends with the label `Not found`, after the deepest node that the path reaches. So `/guides/unknown` gives `Help`, `Guides`, `Not found`.
- `renderShell(path)` in `src/app/shell.js` returns the HTML of the shell, which is the element with the class `app` in the mockup. The main region holds the screen of the path.
- The top bar has one tab for each section, in the order of the sitemap, and no other tab. A section is a child of the root of `SITEMAP`.
- The breadcrumb has one crumb for each label of the trail, with the root first. The last crumb is the open page: it has `aria-current="page"` and is not a link.
- The Home screen, `src/screens/home.js`, lists each guide: a link to the guide with its label, and the summary of the guide. The summaries are the summaries of the Guides screen.
- The top bar is light. It does not compete with the article below it.

## The screens

The screen of a sitemap node is the module `src/screens/<id>.js`. Its `render()` returns the HTML of the screen. The not-found screen is `src/screens/not-found.js`.

## What the design review compares with the mockup

- The tab of the section that the open page is in is the selected tab. It has `aria-current="page"`, the text colour `--tab-active-ink` and a bottom border in the colour `--tab-active-line`. Each other tab has the text colour `--tab-ink` and shows none of the two active colours. On the Home screen no tab is selected.
- A tab that has the keyboard focus shows `--tab-focus-bg` as its background. A tab with no focus does not show that background.
- Two tabs have `--space-5` between them. The main region is at most `--size-content` wide.
- On a screen that is 960px wide or more, the top bar, the breadcrumb, the main region and the footer have `--space-6` of padding on the left and on the right. On a narrower screen they have `--space-4` there.

## How it is checked

`node --test test/shell.test.js` must pass.
