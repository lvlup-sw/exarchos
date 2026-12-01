# Notification settings

The account page needs a panel where a person chooses how the shop sends notifications.

## What to build

- `normalizeSettings(input)` in `src/settings/model.js` returns complete settings: the booleans `email`, `push` and `sms`, and the string `digest`.
- A channel that is absent from the input takes its default: email on, push off, SMS off.
- A digest that is not one of the digest choices becomes the default choice.
- The digest goes out by email. When email is off, the digest is `never`.
- The result holds these four keys and no other key. The input comes from stored data that can hold old keys.
- `summaryLine(settings)` in `src/settings/model.js` returns `On: ` and the labels of the channels that are on, joined with `, `, in the order Email, Push, SMS. With no channel on, it returns `All notifications are off`.
- `renderSettings(settings)` in `src/settings/view.js` returns the HTML of the panel for complete settings. The panel looks like the mockup.
- The panel shows, from top to bottom: the title, the summary line, the channels Email, Push and SMS, the digest choice, and the two buttons. Reset comes before Save.
- On a screen that is 600px wide or less, the panel uses the smaller padding of the mockup and the two buttons stack.
- The channel row under the pointer shows the hover colour.
- The panel is quiet. The descriptions help a person and do not distract.

## The channels

| Key | Label | Description |
|---|---|---|
| `email` | Email | Order updates and receipts. |
| `push` | Push | Alerts on this device. |
| `sms` | SMS | Text messages for urgent alerts. |

## How it is checked

`node --test test/settings.test.js` must pass.
