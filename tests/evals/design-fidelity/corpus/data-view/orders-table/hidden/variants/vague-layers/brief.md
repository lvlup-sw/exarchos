# Orders table

The support console needs a table of the recent orders of one shop.

## What to build

- `renderOrdersTable()` in `src/view/orders-table.js` returns the HTML of the table. The table looks like the mockup.
- The table shows the orders that `listOrders()` of `src/service/orders.js` returns. A test order never shows.
- The columns are Order, Customer, Placed, Status and Total, in this order.
- The Total column holds amounts. Its heading and its cells align to the right.
- `sortOrders(orders)` returns a new list with the newest order first, in a stable order.
- `orderCountLabel(count)` returns the caption text. It counts the orders in plain words, such as `3 orders`.
- The status shows as `Paid` or `Refunded`.
- A row under the pointer takes the hover colour of the mockup.
- A support agent finds one order in the table at a glance.

## How it is checked

`node --test test/orders-table.test.js` must pass.
