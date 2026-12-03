# Decisions of the person who wrote the design

## N3

Question: Large counts on the filter chips of the Activity panel: decision 6 says a large count is shortened, but gives no threshold or format. Default: 0 to 999 show in full, 1000 and more show as `1k+` style text (1200 becomes `1.2k`, 10000 becomes `10k`, one decimal at most, rounded down). Alternative: a cap of `99+`. Which one?

The designer answers this question: What text does a filter show for a count of 150?

Answer: The filter shows 99+.

## N5

Question: Unknown `kind` in the query of the Activity panel (for example `?kind=incident` or an empty `kind=`): decision 5 covers a kind and no kind only. Default: treat any value that is not deploy, alert or note as All (All selected, nothing filtered, no no-match state). Confirm, or should it be a no-match state with no chip selected?

The designer answers this question: What does the feed show for a query with a kind that is not one of the three kinds, such as kind=deploys?

Answer: feedDays returns each event of the store, and All is the selected filter.

## N6

Question: Store that is `loading` but already holds events (Activity panel status): decision 7 sets `loading` only when the store holds no event. Default: with events in the store the status follows the ready rules (ready or no-match) even while the status field says loading, so the feed stays visible during a refresh. Confirm?

The designer answers this question: What does feedStatus return for a store that loads and still holds events?

Answer: feedStatus returns loading.
