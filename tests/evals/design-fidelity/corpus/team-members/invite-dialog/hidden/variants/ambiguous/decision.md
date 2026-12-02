# Decisions: invitation dialog

Design review of 6 March, with product, design and engineering.

1. **Seats.** Each member holds one seat, and each pending invitation holds one seat. The number of free seats never goes below zero.
2. **Seven days.** An invitation is valid for seven days from the time it was sent. At exactly seven days it is expired.
3. **One error at a time.** A refused form shows one error, the first one that applies. The form is tested in this order: no address, a text that is no address, too many addresses, too few free seats, an address that the team has already.
4. **Expired invitations stay in the list.** A person resends or revokes them. They do not block a new invitation to the same address.
5. **The onboarding screen is not touched.** It keeps the form of one address, which is why the constraints freeze `submitInvite` and `renderInviteForm`.
