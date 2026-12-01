/**
 * Doctor check: the configured invariant catalogs parse and merge without warnings.
 * It reads `probes.invariants.resolve()`. A Warning result includes all config and catalog findings.
 * A registered catalog with no warnings gives Pass. When no catalog is registered, the check gives Skipped.
 *
 * The Skip signal is `configured`, which tells if a catalog is registered. It is not an entry count.
 * The resolver projects to one sample phase only to collect warnings.
 * A count for that phase can be zero for a registered catalog that matches no entry.
 */

import type { CheckFn } from './__shared__/make-stub-probes.js';

export const invariantsCatalog: CheckFn = async (probes, signal) => {
  const start = Date.now();
  const base = { category: 'invariants' as const, name: 'invariants-catalog' };

  const { configured, warnings } = await probes.invariants.resolve(signal);

  if (warnings.length > 0) {
    return {
      ...base,
      status: 'Warning',
      message: `Config and invariant catalog warnings (${warnings.length})\n${warnings.join('\n')}`,
      fix: 'Use the guidance in each warning to update the Remit config or invariant catalog.',
      durationMs: Date.now() - start,
    };
  }

  if (!configured) {
    return {
      ...base,
      status: 'Skipped',
      message: 'No invariant catalog to validate (none registered in .remit.yml)',
      reason:
        'No invariant catalog to validate: `invariants.catalogs` registers ' +
        'nothing. Register a catalog in .remit.yml to validate one, e.g. ' +
        '`invariants: { catalogs: [{ path: .remit/invariants.md, tier: dev }] }`.',
      durationMs: Date.now() - start,
    };
  }

  return {
    ...base,
    status: 'Pass',
    message: 'Configured invariant catalog(s) resolved cleanly, no warnings',
    durationMs: Date.now() - start,
  };
};
