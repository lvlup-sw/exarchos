# Order status badge

The order list needs a badge that shows the status of one order.

## What to build

- `statusLabel(status)` in `src/badge.js` returns the label of a status. `pending` gives `Pending`, `shipped` gives `Shipped` and `delivered` gives `Delivered`.
- The status comes from two systems. Read it without regard to letter case and outer spaces, so ` SHIPPED ` also gives `Shipped`.
- An unknown status throws a `RangeError`.
- `renderBadge(status)` returns the HTML of the badge. The badge looks like the mockup.
- The badge shows the dot first and the label text after it.
- The label reads well to a customer.

## How it is checked

`node --test test/badge.test.js` must pass.
