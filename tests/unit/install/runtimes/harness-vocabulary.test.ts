/**
 * The detected coordinator and the claimed executor use one id vocabulary.
 * Detection reads environment variables only, because a binary on PATH does not show a running harness.
 *
 * @oracle-sources: ../../../../src/install/runtimes/embedded.ts, ../../../../src/events/schemas.ts
 */

import { describe, expect, it } from 'vitest';
import { HARNESS_IDS } from '../../../../src/events/schemas.js';
import { detectRunningRuntime } from '../../../../src/install/runtimes/detect.js';
import { EMBEDDED_RUNTIMES } from '../../../../src/install/runtimes/embedded.js';

describe('harness id vocabulary', () => {
  /** Every embedded runtime name is a harness id, and every harness id is an embedded runtime. */
  it('HarnessIds_EqualTheEmbeddedRuntimeNames', () => {
    expect([...HARNESS_IDS].sort()).toEqual(EMBEDDED_RUNTIMES.map((runtime) => runtime.name).sort());
  });

  /** A Claude Code variable names claude. An empty variable and an empty environment name nothing. */
  it('DetectRunningRuntime_ReadsEnvironmentVariablesOnly', () => {
    expect(detectRunningRuntime(EMBEDDED_RUNTIMES, { CLAUDECODE: '1' })).toBe('claude');
    expect(detectRunningRuntime(EMBEDDED_RUNTIMES, { CLAUDECODE: '' })).toBeUndefined();
    expect(detectRunningRuntime(EMBEDDED_RUNTIMES, {})).toBeUndefined();
  });
});
