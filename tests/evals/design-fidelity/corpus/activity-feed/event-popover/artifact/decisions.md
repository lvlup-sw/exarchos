# HRB-402: decisions of the design review

Ana (design), Jonas (tech lead) and Mira (on-call) decided these points. Each one is binding.

1. **A link opens it.** The dashboard has no script. The `event` parameter of the query names the open event, so support can send a link to an open popover. The HTML of the page holds the popover of the open event only: one popover at most, and none when no event is open.
2. **What opens.** An event id that the store does not hold opens nothing. An event that the active filter hides opens nothing. Nothing opens while the store loads.
3. **The page keeps its state.** The link of an event title keeps each other parameter of the query, in its order, and puts `event` last. With the query `range=7d&kind=deploy`, the title link of `ev-104` is `?range=7d&kind=deploy&event=ev-104`. The Close link is the same query with no `event`. With no other parameter it is `?`.
4. **A filter closes it.** A filter link does not hold the `event` parameter. In each other point `feedFilters` stays as HRB-388 made it: its links keep each other parameter, with `kind` last.
5. **Services.** The popover lists the first three service names of the event in stored order, with a comma and a space between two names. When the event has more, ` +N more` follows, where N is the number of the others. An event with no service shows `None`.
6. **Detail.** The popover shows the detail text with no white space at its two ends, and 140 characters of it at most. A longer text shows its first 139 characters and then `…`. A text that is missing or has only white space shows `No details.`
7. **Rows stay rows.** The product analytics count the elements with `data-event` as rows, and the end-to-end suite clicks `a[data-part="title"]`. The popover does not have `data-event`, and each row keeps the elements and the attributes of HRB-388.
