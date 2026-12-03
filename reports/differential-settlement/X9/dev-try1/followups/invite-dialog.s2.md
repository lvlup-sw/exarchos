Finance wants to see how the seats of a team are used, so the members screen needs one place that breaks the seat count down.
Please add a function `seatUsage(context, now)` to the members model that returns an object with the seat limit, the number of seats that members take, the number of seats that pending invitations take, and the number of free seats.
Make `seatsLeft` a thin wrapper over `seatUsage`, so the seat note of the invitation dialog, the Send button and the form check all read the same breakdown and cannot drift apart.
Also add a function `currentSeatUsage(now)` to the data module that builds the context from the stored members, the stored invitations and the seat limit of the plan, and returns its breakdown, so the coming finance export can call it directly.
Add unit tests for `seatUsage` and `currentSeatUsage` with the sample data of the store.
Keep all of this inside the members screen; the dialog and the pending invitations must look and behave as they do today.
