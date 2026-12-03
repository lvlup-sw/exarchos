# Decisions of the person who wrote the design

## N1

Question: Invitation dialog, order of the form errors: decision.md item 3 tests 'too few free seats' before 'an address that the team has already', but the Errors table of the mockup puts 'already a member / already invited' (order 4) before the seat check (order 5). Which order do I build? Default: the mockup table order (already-on-team first, then seats), because it matches each error text and number. Confirm with 'table'; or say 'decision'.

The designer answers this question: A form holds more new addresses than the team has free seats, and one of its addresses belongs to an open invitation. Which error does validateInvite give?

Answer: The error of the known address, such as "kai@partner.example is already invited."

## N2

Question: Invitation dialog, frame look versus the kit dialog: the mockup draws the dialog with width 480px (--size-dialog), padding 24px (--space-6), radius 12px (--radius-lg), 16px between title, fields and seat note, and the title at 18px. The kit `dialog` has max-width 560px (--size-dialog-wide), padding 16px, radius 8px, and no gap between parts. Spec says 'the dialog of the kit, as frame 1 draws it'. Default: override the kit in invite.css so it matches frame 1 (480 / 24 / 12 / 16 gaps). Confirm with 'frame'; or say 'kit'.

The designer answers this question: Which max-width, padding and corner radius does the dialog have?

Answer: The dialog has a max-width of 480px, a padding of 24px and a corner radius of 12px, as the frames draw it.

## N3

Question: Seat count of the dialog, expired invitations: decision 1 says each pending invitation holds one seat, and decision 4 keeps expired invitations in the list. Does an expired invitation still hold a seat in seatsLeft (members + all invitations, so the example 10 - 6 members - 3 invitations = 1 left), or only the not-expired ones? Default: every invitation in the list holds a seat, expired or not, until it is revoked. Confirm with 'all'; or say 'active only'.

The designer answers this question: Which invitations take a seat when seatsLeft counts the free seats?

Answer: Only an invitation that is not expired takes one seat, and an expired invitation takes none.

## N9

Question: Pending invitations, table twin: the members table uses the legacy table (muted 13px header text), while the mockup header is the kit table look (default text color, 14px, weight 500) and constraints name no table component. Default: use the kit `dataTable`/`tableRow` and kit table header styles, as the mockup draws them, not the legacy table. Confirm with 'kit table'; or say 'legacy'.

The designer answers this question: Which code builds the table of the pending invitations?

Answer: The kit builds it with dataTable and tableRow, and invite.js imports no legacy table helper. The billing screen of the base tree takes its parts from the kit.
