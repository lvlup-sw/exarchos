/** The view of the backup settings page. The input kit builds each control, and the view takes the state as an argument. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { FREQUENCIES } from './choices.js';

/** The destinations of the page. */
const PLACES = [
  { value: 'local', label: 'Local disk' },
  { value: 'nas', label: 'NAS' },
  { value: 'drive', label: 'Shared drive' },
  { value: 'vault', label: 'Vault' },
];

/** The copy counts of the page. */
const COUNTS = [
  { value: 5, label: 'Last 5' },
  { value: 10, label: 'Last 10' },
  { value: 30, label: 'Last 30' },
];

/** The hint of a row that the organisation locks. */
const LOCK_HINT = 'Set by your organisation';

/** Returns one section of the page: its anchor, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="backup__section" id="${id}"><h2 class="backup__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for a state. A locked setting is disabled and shows the lock hint. */
export function renderBackupPage({ values, locked }) {
  const lock = (key) => (locked.includes(key) ? { disabled: true, hint: LOCK_HINT } : {});
  const destination = [
    choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: PLACES, value: values.destination, ...lock('destination') }),
    switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt, ...lock('encrypt') }),
  ];
  const schedule = [
    segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lock('frequency') }),
    textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lock('startTime') }),
  ];
  const retention = [
    choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COUNTS, value: values.keepCopies, ...lock('keepCopies') }),
  ];
  const actions = [
    actionButton({ name: 'revert', label: 'Revert', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' }),
  ];
  return [
    '<form class="backup" method="post">',
    '<h1 class="backup__title">Backup settings</h1>',
    section('section-destination', 'Destination', destination),
    section('section-schedule', 'Schedule', schedule),
    section('section-retention', 'Retention', retention),
    `<div class="backup__actions">${actions.join('')}</div>`,
    '</form>',
  ].join('');
}
