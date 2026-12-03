# Decisions of the person who wrote the design

## N1

Question: Activity panel, event title link: the mockup shows only rest (#1f2328) and pointer-over (#0969da). It shows no keyboard focus, no underline and no visited state, and the kit chip and button twins set no focus style either. Default: no underline at rest or on hover, keyboard focus uses the browser's default focus ring, a visited link keeps the rest colour, and hover uses the accent token. Confirm?

The designer answers this question: What colour does an event title have with the keyboard focus on it?

Answer: The title is #0969da, as it is with the pointer over it.

## N3

Question: Activity panel, event row padding: the mockup gives 10px above and below, and 16px or 12px at the sides. No token has 10px. The tokens next to it are space-2 (8px) and space-3 (12px). Which one do I use? Default: space-3 (12px), the nearer step in the kit rhythm. Confirm, or say space-2?

The designer answers this question: What padding does an event row have above and below at 720px and wider?

Answer: An event row has 12px of padding above and below.

## N4

Question: Activity panel, filter counts: decision 6 says a large count is shortened so the chip stays small. It gives no threshold and no format. Default: 0 to 999 shows in full, 1000 and up shows as `1k`, `1.2k` (one decimal, rounded down, no trailing .0), and 10000 and up as `12k`. Counts are always text. Confirm?

The designer answers this question: What text does a filter show for a count of 150?

Answer: The filter shows 99+.

## N5

Question: Activity panel, filter in the query: what does an unknown `kind` do, such as `?kind=foo`, or an explicit `?kind=all`, or an empty `?kind=`? Default: any value that is not `deploy`, `alert` or `note` means All, so All is the selected chip and the feed is unfiltered. Confirm?

The designer answers this question: What does the feed show for a query with a kind that is not one of the three kinds, such as kind=deploys?

Answer: feedDays returns each event of the store, and All is the selected filter.
