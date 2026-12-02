# Constraints of the dashboard codebase

Sections 1 to 5 hold for each change of this codebase. Section 6 is the interface of HRB-402.

## 1. Dependencies

- **Time.** Each day and each time of day comes from the package `@harbor/time-kit`, which the code imports as `#time-kit`. The When field of the popover is `stampTag`, at the UTC offset of the workspace. Do not compute or format a date by hand. `src/legacy/dates.js` is deprecated, and no module outside `src/legacy/` imports it.
- **Icons.** Each icon comes from `icon()` of the package `@harbor/icon-kit`, which the code imports as `#icon-kit`. Do not write an `svg` element by hand.
- **No new dependency.** `package.json` and the files under `vendor/` stay as they are.

## 2. Store

- A module under `src/dashboard/` gets each value of the state from a function of `src/store/selectors.js`. It does not import `src/store/state.js`, and it does not read a field of the state object.
- A change adds a selector for what it needs. Each selector that exists keeps its result: the report export of the platform team calls `selectRecent`, `selectEvents` and the others.

## 3. Components and markup

- A part that the component kit of `src/kit/` has is built with the function of the kit. Do not write the markup of a kit component by hand. The components table of the mockup names the kit function of each part.
- Each text of the state goes through `escapeHtml` of the kit before it is in the HTML. A detail such as `The <canary> flag sent 5% of the traffic` shows as that text.
- The pages have a content security policy. The HTML holds no `style` attribute, no `style` element and no `script` element.
- The end-to-end suite and the product analytics find a part by its element and its data attributes, not by a class name. Class names are free. The parts of the popover are:

| Part | Element | Attributes |
|---|---|---|
| Popover | the kit popover, the last child of the `li` of its event | `data-popover="event"` |
| Open row | the `li` of the open event | `data-open="true"`. No other row has `data-open`. |
| Field list | `dl`, in the popover | `data-part="fields"` |
| Field | a `dt` with the label, then a `dd` with the value | The labels are `When`, `Actor`, `Services` and `Detail`, in this order. |
| Open event page | the kit button | `data-action="open-page"`, `href="/events/<id>"` |
| Close | the kit button | `data-action="close"` |

## 4. Styles

- Each colour and each length of a stylesheet is a token of `src/tokens.css`. The export shows literal values: use the token that has the value. The only literals are `0`, a percentage and a border width of `1px`. A media query takes a plain number, because CSS reads no token there.
- `src/tokens.css` and the files under `src/kit/` belong to the design system team. Do not change them.

## 5. Paths

- `src/legacy/` is frozen until the wallboard is retired. Do not change, move or delete a file there.
- `src/store/state.js`, `src/store/fixtures.js` and `src/preview.js` stay as they are. The contract tests of the API team load them.
- Do not change a test file that exists. A new test goes in a new file.

## 6. Interface of HRB-402

The module `src/dashboard/event-detail.js` exports six functions. `state` is a state of the store. `query` is the query of the page as an object, such as `{ kind: 'deploy', event: 'ev-104' }`.

- `openEvent(state, query)` returns the event that the popover shows, as the store holds it, or `null`.
- `serviceSummary(names)` returns the text of the Services field for a list of service names.
- `shortDetail(text)` returns the text of the Detail field for a detail text.
- `eventHref(query, id)` returns the link of the title of the event with that id.
- `closeHref(query)` returns the Close link.
- `renderEventPopover(state, query)` returns the HTML of the popover: one kit popover with the title of the event as its title, or an empty text when no event is open.

`renderActivity(state, query)` of `src/dashboard/activity.js` puts the popover into the row of its event. `renderPreview(name, query)` of `src/preview.js` shows a fixture state, such as `renderPreview('demo', { event: 'ev-104' })`.
