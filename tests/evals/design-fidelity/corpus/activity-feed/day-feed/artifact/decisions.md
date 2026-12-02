# HRB-388: decisions of the design review

Ana (design), Jonas (tech lead) and Mira (on-call) decided these points. Each one is binding.

1. **Place.** The dashboard shows the Activity panel in place of the Recent activity list. The wallboard keeps the old list and does not show the new panel: the office screen is replaced next quarter.
2. **Deep links.** The support macros link to `/dashboard#recent`. The Activity panel keeps the id `recent`.
3. **Days.** A day is a day of the workspace, at the UTC offset of the workspace. It is not a UTC day. In a workspace at UTC+2, an event of 22:40 UTC is in the group of the next day, and its time shows as `00:40`.
4. **Order.** The newest day is first, and in a day the newest event is first. Events can reach the store late, so the stored order is not the order of time: sort by time. When two events have the same time, the one that the store lists later is first.
5. **Filter.** The filter is the `kind` parameter of the query. With a kind, the feed shows only the events of that kind. A missing value or an unknown value, such as `kind=deploys`, is the filter All.
6. **Counts.** The count of a filter is the number of events of its kind in the store. All counts each event. A count does not change when a filter is active. A count above 99 shows as `99+`.
7. **Filter links.** A filter link keeps each other parameter of the query, in its order, and puts `kind` last. With the query `range=7d`, the link of Deploys is `?range=7d&kind=deploy`. The link of All has no `kind`. With no other parameter it is `?`.
8. **Status.** The status is `loading` while the store loads, also when the store still holds events. It is `empty` when the store holds no event. It is `no-match` when the store holds events and the filter shows none of them. In each other case it is `ready`.
