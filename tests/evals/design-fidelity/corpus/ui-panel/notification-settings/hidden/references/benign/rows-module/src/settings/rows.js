/** The channel rows of the settings panel. Each row holds one kit switch. */
import { toggle } from '#control-kit';

/** Returns the row of one channel. `on` tells if the switch is on. */
export function channelRow(channel, on) {
  const control = toggle({
    id: `notify-${channel.key}`,
    name: channel.key,
    label: channel.label,
    description: channel.description,
    checked: on,
  });
  return `<div class="settings__row">${control}</div>`;
}
