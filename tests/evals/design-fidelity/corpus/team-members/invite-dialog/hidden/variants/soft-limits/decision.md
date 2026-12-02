# Decisions: invitation dialog

Design review of 6 March, with product, design and engineering.

1. **Seats.** Each member holds one seat, and each invitation that is not expired holds one seat. An expired invitation holds no seat. The number of free seats never goes below zero.
2. **Seven days.** An invitation is valid for seven days from the time it was sent. At exactly seven days it is expired.
3. **One error at a time.** A refused form shows one error: the first rule of the mockup table "Errors of the form" that the form breaks, in the order of that table.
4. **Expired invitations stay in the list.** A person resends or revokes them. They do not block a new invitation to the same address.
5. **The onboarding screen is not touched.** It keeps the form of one address, which is why the constraints freeze `submitInvite` and `renderInviteForm`.
