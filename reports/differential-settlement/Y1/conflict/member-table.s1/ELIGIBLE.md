# Decisions of the person who wrote the design

## N1

Question: Members table, narrow layout breakpoint: the mockup note says the Joined column is hidden at "640px and narrower" (and the frame is exactly 640 wide), but constraints.md says the media query applies "below 640px". At exactly 640px should Joined be hidden (max-width: 640px) or shown (max-width: 639px)? Proposed default: follow the mockup and hide it at 640px and narrower.

The designer answers this question: From which viewport width down is the Joined column hidden?

Answer: From 640px down: the column shows at 641px.

## N2

Question: Members table, Role badge label: frame 1 shows "Read-only" for the lowest role, frame 4 shows "Viewer", and the CSV, roleLabel and the Content rules all say Viewer. Should the badge for role `viewer` read "Viewer" (roleLabel)? Proposed default: yes, "Viewer".

The designer answers this question: Which text does the role badge show in the table for a member with the stored role viewer?

Answer: "Read-only".

## N4

Question: Members table, selection vs. search: if `selection` holds ids of members hidden by the current search (or ids that are not in `members` at all), should they count in the bulk bar label and in the can-do check? Proposed default: bulkSummary counts only selected ids that exist in the full `members` list (hidden-by-search members still count), and unknown ids are ignored.

The designer answers this question: The selection holds two ids of members of the list and one id that names no member. Which count does bulkSummary return?

Answer: Only an id that names a member counts, so the count is 2.

## N6

Question: Members table, empty state: the rule says empty means "a search finds no member". If the list is ready, the query is blank (or only spaces) and there are no members at all, should it show the empty heading? And should the heading quote the query as typed or trimmed? Proposed default: blank query with no members shows the table with no rows (no empty heading); with a non-blank query the heading shows the trimmed query, escaped.

The designer answers this question: The list is ready, the search is empty and the team has no member. What stands in the place of the table?

Answer: The heading "No members yet".

## N9

Question: Members table, Last active boundaries: "within the last hour" and "within the last day" leave exact edges and future times open. Proposed default: under 60 minutes (and any time in the future) shows "Active now"; 60 minutes up to under 24 hours shows "N h ago" (floor); 24 hours or more shows "N d ago" (floor); invalid or null shows "Never". Confirm?

The designer answers this question: What does lastActiveLabel return for an activity that is exactly 60 minutes back?

Answer: "1 h ago".
