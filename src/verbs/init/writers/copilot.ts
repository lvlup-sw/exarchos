import type { ConfigWriteResult } from '../schema.js';
import type { RuntimeConfigWriter } from './writer.js';

/** The runtime consumes the local skills installation without a separate config write. */
export class CopilotWriter implements RuntimeConfigWriter {
  readonly runtime = 'copilot';

  async write(): Promise<ConfigWriteResult> {
    return { runtime: this.runtime, status: 'skipped', componentsWritten: [] };
  }
}
