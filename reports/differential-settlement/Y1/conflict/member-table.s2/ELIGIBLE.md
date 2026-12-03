# Decisions of the person who wrote the design

## N2

Question: Member table, Loading and Error states: the spec says the banner shows "below its head" but not what happens to the table and bulk bar. Default: in loading or error the table, the bulk bar and the empty heading are all omitted, whatever the selection, and only the head (title, search, export) plus the banner show. Confirm?

The designer answers this question: What does the screen show below its head while the status is "loading"?

Answer: The status banner only, in the place of the table.

## N6

Question: Member table, selection that includes ids of members the search hides: should bulkSummary and the "N members selected" label count only visible rows or the whole selection? Default: count the whole selection that matches a real member, ignore ids that match no member, and show no selected background on hidden rows. Confirm?

The designer answers this question: The selection holds two ids of members of the list and one id that names no member. Which count does bulkSummary return?

Answer: Only an id that names a member counts, so the count is 2.

## N7

Question: Member table, Last active label: what shows for a timestamp in the future (clock skew), at exactly 60 minutes, at exactly 24 hours, and when the state has no `now`? Default: future or under 60 min = "Active now", exactly 60 min = "1 h ago", exactly 24 h = "1 d ago", and a missing `now` falls back to the current time. Confirm?

The designer answers this question: What does lastActiveLabel return for an activity that is exactly 60 minutes back?

Answer: "1 h ago".

## N10

Question: Member table, empty states: (a) when a search finds nothing the heading shows the query. Should the query shown be trimmed (like filterMembers does) or raw? (b) when the member list itself is empty and there is no query, what shows? Default: trimmed query, escaped, and with no members and no query the ready table shows with just its head and no rows, no empty heading. Confirm?

The designer answers this question: The list is ready, the search is empty and the team has no member. What stands in the place of the table?

Answer: The heading "No members yet".

## N12

Question: Member table, role column text: the mockup frame 1 shows the badge "Read-only" for the viewer role, while frame 4, roleLabel and the CSV use "Viewer". Default: badges show roleLabel(role), so "Viewer". Confirm?

The designer answers this question: Which text does the role badge show in the table for a member with the stored role viewer?

Answer: "Read-only".
