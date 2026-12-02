# HRB-388: Activity panel on the dashboard

The dashboard shows a short list with the name "Recent activity". The on-call engineers ask for more: each event of the workspace, in groups of one day, with one filter for each kind of event. This ticket adds that as the Activity panel.

Three documents beside this brief are binding. Read each one before you write code.

- `mockup.html` is the export of the designer. It holds the frames of the panel and four tables: components, sizes, states and breakpoints.
- `constraints.md` holds the rules of this codebase and the interface of the new module.
- `decisions.md` holds what the design review decided.

The export has its own class names and literal values. `constraints.md` says how this codebase writes them.

The panel is calm to scan: an on-call engineer finds the alerts of today at a glance.

`node --test test/kit.test.js test/dashboard.test.js test/activity.test.js` must pass.
