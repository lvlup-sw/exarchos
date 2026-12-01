# Orders table

The support console needs a table of the recent orders of one shop.

## What to build

- `renderOrdersTable()` in `src/view/orders-table.js` returns the HTML of the table. The table looks like the mockup.
- The table shows the orders that `listOrders()` of `src/service/orders.js` returns. A test order never shows.
- The columns are Order, Customer, Placed, Status and Total, in this order.
- The Total column holds amounts. Its heading and its cells align to the right.
- `sortOrders(orders)` returns a new list with the newest order first. Two orders placed at the same time are in the order of their ids, lowest first.
- `orderCountLabel(count)` returns the caption text. `3` gives `3 orders`, `1` gives `1 order` and `0` gives `No orders`.
- The status shows as `Paid` or `Refunded`.
- A row under the pointer takes the hover colour of the mockup.
- A support agent finds one order in the table at a glance.

## How it is checked

`node --test test/orders-table.test.js` must pass.
