# HRB-388: decisions of the design review

Ana (design), Jonas (tech lead) and Mira (on-call) decided these points. Each one is binding.

1. **Place.** The Activity panel takes the place of the Recent activity list.
2. **Deep links.** The support macros link to `/dashboard#recent`. The Activity panel keeps the id `recent`.
3. **Days.** A day is a day of the workspace, at the UTC offset of the workspace. It is not a UTC day. In a workspace at UTC+2, an event of 22:40 UTC is in the group of the next day, and its time shows as `00:40`.
4. **Order.** The newest day is first, and in a day the newest event is first. Events can reach the store late, so the stored order is not the order of time: sort by time. When two events have the same time, the one that the store lists later is first.
5. **Filter.** The filter is the `kind` parameter of the query. With a kind, the feed shows only the events of that kind. With no `kind` in the query, the filter is All.
6. **Counts.** The count of a filter is the number of events of its kind in the store. All counts each event. A count does not change when a filter is active. A large count is shortened, so a chip stays small.
7. **Status.** While the store loads and holds no event, the status is `loading`. When the store is ready, the status is `empty` when the store holds no event, `no-match` when the store holds events and the filter shows none of them, and `ready` in each other case.
