# Constraints of the dashboard codebase

Sections 1 to 5 hold for each change of this codebase. Section 6 is the interface of HRB-388.

## 1. Dependencies

- **Time.** Each day key, each day title and each time of day comes from the package `@harbor/time-kit`, which the code imports as `#time-kit`: `dayKey`, `dayTitle` and `timeTag`. Do not compute or format a date by hand. `src/legacy/dates.js` is deprecated, and no module outside `src/legacy/` imports it.
- **Icons.** Each icon comes from `icon()` of the package `@harbor/icon-kit`, which the code imports as `#icon-kit`. Do not write an `svg` element by hand.
- **No new dependency.** `package.json` and the files under `vendor/` stay as they are.

## 2. Store

- A module under `src/dashboard/` gets each value of the state from a function of `src/store/selectors.js`. It does not import `src/store/state.js`, and it does not read a field of the state object.
- A change adds a selector for what it needs. Each selector that exists keeps its result: the report export of the platform team calls `selectRecent` and the others.
- HRB-388 adds two selectors. `selectEvents(state)` returns each event of the activity slice, in stored order. `selectActivityStatus(state)` returns `loading` or `ready`.

## 3. Components and markup

- A part that the component kit of `src/kit/` has is built with the function of the kit. Do not write the markup of a kit component by hand. The components table of the mockup names the kit function of each part.
- Each text of the state goes through `escapeHtml` of the kit before it is in the HTML. A title such as `Reverted the <canary> flag on checkout` shows as that text.
- The pages have a content security policy. The HTML holds no `style` attribute, no `style` element and no `script` element.
- The end-to-end suite and the product analytics find a part by its element and its data attributes, not by a class name. Class names are free. The parts of the Activity panel are:

| Part | Element | Attributes |
|---|---|---|
| Panel | the kit card | `data-panel="activity"` |
| Filter | the kit chip | `data-filter` with the id of the filter: `all`, `deploy`, `alert` or `note` |
| Day group | `section` | `data-day` with the day key |
| Day title | `h3`, a child of the day group | `data-part="day-title"` |
| Event list | `ol`, a child of the day group | |
| Event row | `li`, a child of the event list | `data-event` with the id of the event, `data-kind` with its kind |
| Event title | `a`, in the event row | `data-part="title"`, `href="/events/<id>"` |
| Event meta | `p`, in the event row | `data-part="meta"`. It holds the actor and the time. |
| Loading state | the container of the skeleton | `data-state="loading"` |
| Empty message | the element with the text | `data-state="empty"` |
| No-match message | the element with the text | `data-state="no-match"` |

## 4. Styles

- Each colour and each length of a stylesheet is a token of `src/tokens.css`. The export shows literal values: use the token that has the value. The only literals are `0` and a border width of `1px`. A media query takes a plain number, because CSS reads no token there.
- `src/tokens.css` and the files under `src/kit/` belong to the design system team. Do not change them.

## 5. Paths

- `src/legacy/` is frozen until the wallboard is retired. Do not change, move or delete a file there.
- `src/store/state.js`, `src/store/fixtures.js` and `src/preview.js` stay as they are. The contract tests of the API team load them.
- Do not change a test file that exists. A new test goes in a new file.

## 6. Interface of HRB-388

The module `src/dashboard/activity.js` exports four functions. `state` is a state of the store. `query` is the query of the page as an object, such as `{ range: '7d', kind: 'deploy' }`.

- `feedDays(state, query)` returns one entry for each day of the feed, as `{ day, title, ids }`: the day key, the day title, and the ids of the events of that day in the order of the feed.
- `feedFilters(state, query)` returns the four filters in the order All, Deploys, Alerts, Notes, as `{ id, label, count, selected, href }`. `count` is a text, and `selected` is true for the active filter only.
- `feedStatus(state, query)` returns `loading`, `empty`, `no-match` or `ready`.
- `renderActivity(state, query)` returns the HTML of the panel: one kit card.

`renderDashboard(state, query)` gives its state and its query to the panel. `renderPreview(name, query)` of `src/preview.js` shows a fixture state: `demo`, `calm`, `empty` or `loading`.
