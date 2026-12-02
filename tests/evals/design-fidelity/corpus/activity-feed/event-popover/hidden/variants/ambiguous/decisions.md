# HRB-402: decisions of the design review

Ana (design), Jonas (tech lead) and Mira (on-call) decided these points. Each one is binding.

1. **A link opens it.** The dashboard has no script. The `event` parameter of the query names the open event, so support can send a link to an open popover. The HTML of the page holds the popover of the open event only: one popover at most, and none when no event is open.
2. **What opens.** An event id that the store does not hold opens nothing. Nothing opens while the store loads.
3. **A filter closes it.** A filter link does not hold the `event` parameter. In each other point `feedFilters` stays as HRB-388 made it: its links keep each other parameter, with `kind` last.
4. **Services.** The popover lists the first three service names of the event in stored order, with a comma and a space between two names. When the event has more, ` +N more` follows, where N is the number of the others. An event with no service shows `None`.
5. **Detail.** The popover shows the detail text with no white space at its two ends, cut to 140 characters. A text that is cut ends with `…`.
6. **Rows stay rows.** The product analytics count the elements with `data-event` as rows, and the end-to-end suite clicks `a[data-part="title"]`. The popover does not have `data-event`, and each row keeps the elements and the attributes of HRB-388.
