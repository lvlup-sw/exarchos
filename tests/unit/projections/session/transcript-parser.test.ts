import { describe, it, expect } from 'vitest';
import { test as fcTest } from '@fast-check/vitest';
import * as fc from 'fast-check';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import type { SessionToolEvent, SessionMetadata } from '../../../../tools/audit/core/call-shape/transcript-types.js';

const FIXTURE_PATH = path.resolve(import.meta.dirname, '__fixtures__', 'sample-transcript.jsonl');

async function loadFixtureLines(): Promise<unknown[]> {
  const content = await fs.readFile(FIXTURE_PATH, 'utf-8');
  return content
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line));
}

describe('Transcript Parser — Tool Call Extraction', () => {
  it('extractToolCalls_SingleToolUse_ReturnsOneToolEvent', async () => {
    const { extractToolCalls } = await import('../../../../tools/audit/core/call-shape/transcript-calls.js');
    const lines: unknown[] = [
      {
        sessionId: 'sess-1',
        type: 'assistant',
        uuid: 'a1',
        timestamp: '2026-02-24T10:00:01.000Z',
        message: {
          model: 'claude-opus-4-6',
          content: [
            {
              type: 'tool_use',
              id: 'toolu_001',
              name: 'Write',
              input: { file_path: '/tmp/hello.ts', content: 'hello' },
            },
          ],
          usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        },
      },
      {
        sessionId: 'sess-1',
        type: 'user',
        uuid: 'u2',
        timestamp: '2026-02-24T10:00:02.000Z',
        message: {
          content: [
            { type: 'tool_result', tool_use_id: 'toolu_001', content: 'File written successfully' },
          ],
        },
      },
    ];

    const metadata: SessionMetadata = { sessionId: 'sess-1' };
    const events = extractToolCalls(lines, metadata);

    expect(events).toHaveLength(1);
    expect(events[0].t).toBe('tool');
    expect(events[0].tool).toBe('Write');
    expect(events[0].sid).toBe('sess-1');
  });

  it('extractToolCalls_MultipleToolUses_ReturnsAllToolEvents', async () => {
    const { extractToolCalls } = await import('../../../../tools/audit/core/call-shape/transcript-calls.js');
    const lines = await loadFixtureLines();
    const metadata: SessionMetadata = { sessionId: 'test-session' };
    const events = extractToolCalls(lines, metadata);

    expect(events).toHaveLength(3);
    expect(events.map((e) => e.tool)).toEqual([
      'Write',
      'Read',
      'mcp__plugin_remit_remit__remit_workflow',
    ]);
  });

  it('extractToolCalls_ToolUseWithFileInput_ExtractsFilePaths', async () => {
    const { extractToolCalls } = await import('../../../../tools/audit/core/call-shape/transcript-calls.js');
    const lines = await loadFixtureLines();
    const metadata: SessionMetadata = { sessionId: 'test-session' };
    const events = extractToolCalls(lines, metadata);

    const writeEvent = events.find((e) => e.tool === 'Write');
    expect(writeEvent).toBeDefined();
    expect(writeEvent!.files).toContain('/tmp/hello.ts');

    const readEvent = events.find((e) => e.tool === 'Read');
    expect(readEvent).toBeDefined();
    expect(readEvent!.files).toContain('/tmp/hello.ts');
  });

  /** A `tool_use` without a matching `tool_result` still gives a tool event, with an `outB` of 0. */
  it('extractToolCalls_MissingToolResult_SkipsGracefully', async () => {
    const { extractToolCalls } = await import('../../../../tools/audit/core/call-shape/transcript-calls.js');
    const lines: unknown[] = [
      {
        sessionId: 'sess-1',
        type: 'assistant',
        uuid: 'a1',
        timestamp: '2026-02-24T10:00:01.000Z',
        message: {
          model: 'claude-opus-4-6',
          content: [
            {
              type: 'tool_use',
              id: 'toolu_orphan',
              name: 'Bash',
              input: { command: 'echo hello' },
            },
          ],
          usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        },
      },
    ];

    const metadata: SessionMetadata = { sessionId: 'sess-1' };
    const events = extractToolCalls(lines, metadata);

    expect(events).toHaveLength(1);
    expect(events[0].tool).toBe('Bash');
    expect(events[0].outB).toBe(0);
  });

  it('extractToolCalls_CategorizesMcpVsNativeTools', async () => {
    const { extractToolCalls } = await import('../../../../tools/audit/core/call-shape/transcript-calls.js');
    const lines = await loadFixtureLines();
    const metadata: SessionMetadata = { sessionId: 'test-session' };
    const events = extractToolCalls(lines, metadata);

    const writeEvent = events.find((e) => e.tool === 'Write');
    expect(writeEvent!.cat).toBe('native');

    const readEvent = events.find((e) => e.tool === 'Read');
    expect(readEvent!.cat).toBe('native');

    const remitEvent = events.find((e) =>
      e.tool === 'mcp__plugin_remit_remit__remit_workflow',
    );
    expect(remitEvent!.cat).toBe('mcp_remit');
  });

  fcTest.prop([
    fc.array(
      fc.record({
        id: fc.uuid(),
        name: fc.oneof(
          fc.constant('Write'),
          fc.constant('Read'),
          fc.constant('Bash'),
          fc.constant('mcp__plugin_remit_remit__remit_workflow'),
          fc.constant('mcp__plugin_github_github__get_me'),
        ),
      }),
      { minLength: 1, maxLength: 20 },
    ),
  ])('extractToolCalls_AllToolUseBlocksProduceEvents', async (toolUses) => {
    const { extractToolCalls } = await import('../../../../tools/audit/core/call-shape/transcript-calls.js');
    const lines: unknown[] = [];

    for (let i = 0; i < toolUses.length; i++) {
      const tu = toolUses[i];
      lines.push({
        sessionId: 'prop-session',
        type: 'assistant',
        uuid: `a${i}`,
        timestamp: new Date(Date.now() + i * 1000).toISOString(),
        message: {
          model: 'claude-opus-4-6',
          content: [
            {
              type: 'tool_use',
              id: `toolu_${i}`,
              name: tu.name,
              input: {},
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
        },
      });
      lines.push({
        sessionId: 'prop-session',
        type: 'user',
        uuid: `u${i}`,
        timestamp: new Date(Date.now() + i * 1000 + 500).toISOString(),
        message: {
          content: [
            { type: 'tool_result', tool_use_id: `toolu_${i}`, content: 'ok' },
          ],
        },
      });
    }

    const metadata: SessionMetadata = { sessionId: 'prop-session' };
    const events = extractToolCalls(lines, metadata);
    expect(events).toHaveLength(toolUses.length);
  });
});
