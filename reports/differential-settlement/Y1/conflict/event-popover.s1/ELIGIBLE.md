# Decisions of the person who wrote the design

## N1

Question: Activity panel, popover Detail field: the cut rule. The mockup frame ends the long ev-104 detail at 'now…' (138 characters in all, a cut at a word boundary). Decision 5 says 'cut to 140 characters' and 'ends with …'. Which rule do I build? My default: keep the first 140 characters of the trimmed text, trim the white space at the new end, then add '…', so the result can be 141 characters. The alternative is 139 characters plus '…' (140 in all), or a cut at a word boundary. Reply 'default' to confirm.

The designer answers this question: What does shortDetail return for a detail text of 141 characters with no white space?

Answer: The first 139 characters and then the ellipsis: 140 characters.

## N3

Question: Activity panel, eventHref and closeHref: which query parameters do they keep? The tests only show eventHref({}, 'e2') = '?event=e2' and closeHref({event:'e2'}) = '?'. My default: both keep each other parameter (range, kind) in query order, drop any old event, and eventHref puts event last, so '?range=7d&kind=deploy&event=ev-104' and the close link '?range=7d&kind=deploy'. Alternative: event first, or drop the other parameters. Reply 'default' to confirm.

The designer answers this question: What does eventHref return for the query range=7d&kind=deploy and the event ev-104?

Answer: eventHref returns ?range=7d&kind=deploy&event=ev-104.

## N4

Question: Activity panel, popover Detail field when the event has no detail text, or only white space (ev-106 has no detail, ev-108 has '   '). The Detail label and the field order are fixed, but the value is not decided. My default: keep the Detail dt and show 'None' in the dd, as Services does for no service. Alternative: leave the dd empty, or leave out the Detail row. Reply 'None' to confirm.

The designer answers this question: What does shortDetail return for a detail text that is missing or has only white space?

Answer: shortDetail returns the text "No details."

## N5

Question: Activity panel, an event in the query that the active filter hides (for example ?kind=alert&event=ev-104, built by hand or from an old link). Decision 2 only covers ids that the store does not hold. My default: no popover, because the row of that event is not in the page, and the page holds no orphan popover. Alternative: show the popover for it outside the feed. Reply 'no popover' to confirm.

The designer answers this question: What does openEvent return for an event that the store holds and the active filter hides?

Answer: openEvent returns null.

## N6

Question: Activity panel, popover width at 720px and wider. The mockup says 300px, but src/tokens.css has only --size-popover: 320px and the constraints allow no literal length. My default: use width: var(--size-popover), so 320px, not 300px. Reply 'token' to confirm, or give another token.

The designer answers this question: How wide is the popover at 720px and wider?

Answer: The popover is 320px wide.

## N7

Question: Activity panel, row of the open event: hover and keyboard focus. The mockup shows a plain row hover (#f6f8fa) and an open row (#ddf4ff, 'no other row has this background'), but not a hover on the open row. The twin rows have no hover or focus rule on the li. My default: no hover change on the li, the open row keeps the accent-subtle background on hover, the title link keeps its existing hover and focus-visible colour, and the popover buttons use the kit hover and focus. Reply 'default' to confirm.

The designer answers this question: What background does an event row have with the pointer over it?

Answer: The row has the background #f6f8fa.
