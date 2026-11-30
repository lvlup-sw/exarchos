/** The live CLI is a client of the invocation contract (INV-2). */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

const SOURCE = new URL('../../../src/', import.meta.url);

describe('CLI adapter direction', () => {
  it('uses the linked contract client and has no stdio adapter', () => {
    const cli = readFileSync(new URL('adapters/cli/cli.ts', SOURCE), 'utf8');
    const generatedClient = readFileSync(new URL('contract/cli/generated-client.ts', SOURCE), 'utf8');

    expect(existsSync(new URL('adapters/mcp/', SOURCE))).toBe(false);
    expect(cli).toMatch(/from ['"]\.\.\/\.\.\/contract\/cli\/generated-client\.js['"]/);
    expect(generatedClient).toMatch(/import\(['"]\.\/linked-request\.js['"]\)/);
  });
});
