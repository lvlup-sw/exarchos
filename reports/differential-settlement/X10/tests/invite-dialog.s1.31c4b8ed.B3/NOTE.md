Domain: seatsLeft(context, now) over seat limit 0-12, members 0-12, open invitations 0-6 (1 day old or 7 days less 1 second), expired invitations 0-3 (9 days old or exactly 7 days).
Rule: free seats = max(0, seatLimit - members - open invitations); the designer left expired invitations to the builder, so they hold a seat for all or for none.
