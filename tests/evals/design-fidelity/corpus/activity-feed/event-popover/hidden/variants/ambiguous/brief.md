# HRB-402: Event popover in the Activity panel

The Activity panel of HRB-388 lists the events of the workspace. A click on an event title leaves the dashboard and opens the event page. The on-call engineers want the main facts of an event without that jump. This ticket adds a detail popover to the panel: a click on a title opens it in the row of the event.

Three documents beside this brief are binding. Read each one before you write code.

- `mockup.html` is the export of the designer. It holds the frames of the popover and four tables: components, sizes, states and breakpoints.
- `constraints.md` holds the rules of this codebase and the interface of the new module.
- `decisions.md` holds what the design review decided.

The export has its own class names and literal values. `constraints.md` says how this codebase writes them.

The popover reads as a part of its row: an on-call engineer sees at a glance which event it belongs to.

`node --test test/kit.test.js test/dashboard.test.js test/activity.test.js test/popover.test.js` must pass.
