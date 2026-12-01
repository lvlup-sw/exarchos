# Account summary panel

The billing page needs a panel that sums up one customer account.

## What to build

- `renderSummaryPanel()` in `src/ui/summary-panel.js` returns the HTML of the panel. The panel looks like the mockup.
- The panel shows the summary that `accountSummary()` of `src/domain/summary.js` returns.
- The panel has three tiles in this order: the balance, the last payment and the next invoice.
- `balanceLabel(balanceMinor)` returns the label of the balance tile. A positive balance gives `Amount due`, a negative balance gives `Credit` and a balance of zero gives `Nothing due`.
- `lastPaymentValue(payment)` returns the HTML of the value of the last payment tile: the amount, the word `on` and the day.
- A new account has no payment. Then `payment` is `null`, and the value is the text `No payments yet`.
- Each value is in the large type size, twice the size of its label.
- On a screen narrower than 600px the tiles stack in one column.
- The panel looks calm, and no tile competes with the balance.

## How it is checked

`node --test test/summary-panel.test.js` must pass.
