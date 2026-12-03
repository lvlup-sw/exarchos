/** The `doctor` registration of `remit`: the local environment diagnosis and its `--fix` repair. */
import { EnvelopeSchema } from '../../../contract/schemas/envelope.js';
import { withCappedShape } from '../../../output-schema-declaration.js';
import { DoctorResultSchema } from '../../../verbs/doctor/schema.js';
import { z } from 'zod';
import { declared, none, withActionContract } from '../../action-contract.js';
import { LOCAL_MUTATION } from '../../annotations.js';
import { ALL_PHASES, ROLE_ANY } from '../../phases.js';
import type { BuiltinActionDraft, BuiltinToolAction } from '../../types.js';

function contracted(action: BuiltinActionDraft, contract: unknown): BuiltinToolAction {
  return withActionContract(action, contract, { annotations: action.annotations });
}

export const doctorActions: readonly BuiltinToolAction[] = [
  contracted(
    {
      name: 'doctor',
      description: 'Run remit environment diagnostics — checks across runtime, storage, VCS, agent config, plugin, env, and remote surfaces. Read-only by default; emits diagnostic.executed on completion. Pass --fix to repair reconcilable drift through the shared onboarding reconciler (the same apply onboard uses) — under --fix it emits onboard.requested then onboard.executed with trigger doctor-fix (NOT diagnostic.executed) and re-runs the checks to report residuals. Do not use --fix for a read-only diagnosis; omit it.',
      schema: z.object({
        timeoutMs: z.number().int().positive().optional(),
        format: z.enum(['table', 'json']).optional(),
        /**
         * Repairs reconcilable drift through the shared reconciler. `addFlagsFromSchema` makes the
         * CLI `--fix` flag from this field.
         */
        fix: z.boolean().optional(),
      }),
      phases: ALL_PHASES,
      roles: ROLE_ANY,
      outputSchema: withCappedShape(EnvelopeSchema(DoctorResultSchema)),
      /**
       * `doctor` appends an event on each call, so the annotation is a local mutation. A read-only
       * annotation lets a read-only client cause event-store writes.
       */
      annotations: LOCAL_MUTATION,
    },
    {
      requires: none('doctor diagnoses the local environment without an admission obligation'),
      ensures: none('diagnostics and fix record different events on their respective streams'),
      needs: declared('fs:read', 'fs:write'),
      touches: {
        frame: 'single-machine',
        resources: declared(
          { kind: 'stream', selector: 'remit-doctor' },
          { kind: 'stream', selector: 'remit-onboard' },
          { kind: 'path', selector: '.remit' },
        ),
      },
      executionAuthority: { kind: 'local' },
      replay: { kind: 'claim-required', scope: 'stream-subject-request' },
      emissions: declared(
        {
          event: 'diagnostic.executed',
          condition: 'conditional',
          description: 'On the read-only path (no --fix)',
          role: 'primary',
          owner: 'orchestrate',
        },
        {
          event: 'onboard.requested',
          condition: 'conditional',
          description: 'Under --fix (shared reconciler intent)',
          role: 'recovery',
          owner: 'orchestrate',
          recoveryExpiresAt: '2027-12-31T00:00:00.000Z',
        },
        {
          event: 'onboard.executed',
          condition: 'conditional',
          description: 'Under --fix (shared reconciler result)',
          role: 'recovery',
          owner: 'orchestrate',
          recoveryExpiresAt: '2027-12-31T00:00:00.000Z',
        },
      ),
    },
  ),
];
