/** The view of the backup settings page. The input kit builds each control, and the view takes the state as an argument. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** Returns the sections of the page for the settings: the anchor, the heading and the rows of each one. */
function sectionsOf(values, lock) {
  return [
    {
      anchor: 'section-destination',
      heading: 'Destination',
      rows: [
        choiceField({ ...lock('destination'), id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination }),
        switchField({ ...lock('encrypt'), id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt }),
      ],
    },
    {
      anchor: 'section-schedule',
      heading: 'Schedule',
      rows: [
        segmentedField({ ...lock('frequency'), id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency }),
        textField({ ...lock('startTime'), id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime }),
      ],
    },
    {
      anchor: 'section-retention',
      heading: 'Retention',
      rows: [choiceField({ ...lock('keepCopies'), id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies })],
    },
  ];
}

/** Returns the HTML of the page for a state. A locked setting is disabled and shows the lock hint. */
export function renderBackupPage({ values, locked }) {
  const fixed = new Set(locked);
  const lock = (key) => ({ disabled: fixed.has(key), hint: fixed.has(key) ? 'Set by your organisation' : '' });
  const sections = sectionsOf(values, lock).map(
    (entry) => `<section id="${entry.anchor}" class="backup__section"><h2 class="backup__heading">${entry.heading}</h2>${entry.rows.join('')}</section>`,
  );
  const revert = actionButton({ name: 'revert', label: 'Revert', type: 'reset' });
  const save = actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' });
  return `<form method="post" class="backup"><h1 class="backup__title">Backup settings</h1>${sections.join('')}<div class="backup__actions">${revert}${save}</div></form>`;
}
