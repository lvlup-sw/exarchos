/**
 * Tests of the design spec: the adapters, the refusals of `compileSpec`, the derived probes and the token reader.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { tokenValue } from '../../../tools/evals/design-fidelity/differential/spec-probes.js';
import { compileSpec, markdownAnchors, mockupAnchors, probeProperties, tokenAnchors } from '../../../tools/evals/design-fidelity/differential/spec.js';

/** The temporary handoff roots of the tests. */
const roots: string[] = [];

/** Writes a handoff root with a brief, a mockup and a token file. */
function handoff(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'spec-test-'));
  roots.push(root);
  fs.writeFileSync(path.join(root, 'brief.md'), '# Panel\n\nThe panel looks like the mockup.\nNo part competes with the Save button.\n');
  fs.writeFileSync(path.join(root, 'mockup.html'), '<style>.panel__avatar { background: var(--color-accent); border-radius: 50% }</style>\n<div class="panel__avatar">AL</div>\n');
  fs.writeFileSync(path.join(root, 'tokens.css'), ':root { --color-accent: #2563eb; }\n');
  return root;
}

/** A valid proposal for the handoff of `handoff`. */
function proposal(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    schema: 'remit-design-spec.v1',
    sources: [
      { id: 'brief', kind: 'markdown', path: 'brief.md' },
      { id: 'mockup', kind: 'html-mockup', path: 'mockup.html' },
      { id: 'tokens', kind: 'css-tokens', path: 'tokens.css' },
    ],
    surface: [{ id: 'avatar', kind: 'element', render: 'filled', select: '.panel__avatar', anchors: ['mockup#rule1', 'mockup#node1'] }],
    obligations: [
      {
        id: 'avatar-fill',
        type: 'visual',
        statement: 'The avatar has the fill of the mockup, or a calm fill.',
        surface: ['avatar'],
        quotes: [
          { anchor: 'mockup#rule1', text: 'background: var(--color-accent)' },
          { anchor: 'brief#L4', text: 'No part competes with the Save button.' },
        ],
        status: 'conflict',
      },
    ],
    ...overrides,
  };
}

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('adapters', () => {
  it('gives one line anchor for each line that is not empty, numbered from 1', () => {
    expect(markdownAnchors('brief', 'a\n\nb').map((anchor) => anchor.id)).toEqual(['brief#L1', 'brief#L3']);
  });

  it('gives a rule anchor with its declarations and a node anchor for an element with a class', () => {
    const anchors = mockupAnchors('mockup', '<style>.Pop { z-index: 1; width: 320px }</style><div class="Pop">x</div><p>y</p>');
    const rule = anchors.find((anchor) => anchor.kind === 'style-rule');
    expect(rule).toMatchObject({ id: 'mockup#rule1', key: '.Pop', declarations: { 'z-index': '1', width: '320px' } });
    expect(anchors.filter((anchor) => anchor.kind === 'dom-node').map((anchor) => anchor.key)).toEqual(['div']);
  });

  it('gives a token anchor for each custom property declaration', () => {
    expect(tokenAnchors('tokens', ':root { --a: 1px; --b: red }').filter((anchor) => anchor.kind === 'token').map((anchor) => anchor.id)).toEqual(['tokens#--a', 'tokens#--b']);
  });
});

describe('compileSpec', () => {
  it('compiles a valid proposal, derives two probes for an element and gives a digest', () => {
    const { spec, problems } = compileSpec(proposal(), handoff());
    expect(problems).toEqual([]);
    expect(spec?.probes.map((probe) => probe.kind)).toEqual(['dom-structure', 'style']);
    expect(spec?.probes[1]?.properties).toContain('background-color');
    expect(spec?.probes[1]?.properties).toContain('border-top-left-radius');
    expect(spec?.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
  });

  it('gives one digest for one proposal on one handoff', () => {
    const root = handoff();
    expect(compileSpec(proposal(), root).spec?.digest).toBe(compileSpec(proposal(), root).spec?.digest);
  });

  it('refuses a quote that is not verbatim', () => {
    const changed = proposal();
    const obligations = changed['obligations'] as { quotes: { anchor: string; text: string }[] }[];
    if (obligations[0]?.quotes[1] !== undefined) obligations[0].quotes[1].text = 'Nothing competes with Save.';
    expect(compileSpec(changed, handoff()).problems.map((problem) => problem.message)).toContain('the quote is not verbatim in brief#L4');
  });

  it('refuses an anchor that does not resolve and a source that is not a file of the handoff', () => {
    const changed = proposal({ sources: [{ id: 'brief', kind: 'markdown', path: '../outside.md' }] });
    const messages = compileSpec(changed, handoff()).problems.map((problem) => problem.message);
    expect(messages).toContain('the source ../outside.md is not a file of the handoff');
    expect(messages.some((message) => message.includes('does not resolve'))).toBe(true);
  });

  it('refuses a conflict that cites one anchor', () => {
    const changed = proposal();
    const obligations = changed['obligations'] as { quotes: unknown[] }[];
    obligations[0]?.quotes.splice(1, 1);
    expect(compileSpec(changed, handoff()).problems.map((problem) => problem.message)).toContain('a conflict cites two anchors or more');
  });

  it('accepts an open obligation with no quote', () => {
    const changed = proposal({ obligations: [{ id: 'stacking', type: 'visual', statement: 'The popover lies over the rows.', surface: ['avatar'], status: 'open' }] });
    expect(compileSpec(changed, handoff()).problems).toEqual([]);
  });
});

describe('probe properties and tokens', () => {
  it('expands each shorthand to its longhands and keeps a property outside the checked list', () => {
    const properties = probeProperties(['gap', 'border-radius', 'z-index', 'padding']);
    expect(properties).toEqual(expect.arrayContaining(['row-gap', 'column-gap', 'border-top-left-radius', 'z-index', 'padding-top']));
    expect(properties).not.toContain('gap');
  });

  it('reads the last declaration of a token', () => {
    expect(tokenValue(':root { --a: 1px; }\n.dark { --a: 2px }', '--a')).toBe('2px');
    expect(tokenValue(':root { --a: 1px; }', '--b')).toBeNull();
  });
});

describe('spec packet', () => {
  it('offers each design document and each stylesheet with a token as a source, with unique ids', async () => {
    const { packetSources } = await import('../../../tools/evals/design-fidelity/differential/spec-packet.js');
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'packet-test-'));
    roots.push(root);
    fs.mkdirSync(path.join(root, 'design'));
    fs.mkdirSync(path.join(root, 'src', 'a'), { recursive: true });
    fs.writeFileSync(path.join(root, 'design', 'brief.md'), '# B\n');
    fs.writeFileSync(path.join(root, 'design', 'mockup.html'), '<p>x</p>\n');
    fs.writeFileSync(path.join(root, 'src', 'tokens.css'), ':root { --a: 1px; }\n');
    fs.writeFileSync(path.join(root, 'src', 'a', 'tokens.css'), ':root { --b: 2px; }\n');
    fs.writeFileSync(path.join(root, 'src', 'plain.css'), 'p { color: red }\n');
    expect(packetSources(root)).toEqual([
      { id: 'brief', kind: 'markdown', path: 'design/brief.md' },
      { id: 'mockup', kind: 'html-mockup', path: 'design/mockup.html' },
      { id: 'tokens', kind: 'css-tokens', path: 'src/a/tokens.css' },
      { id: 'tokens-2', kind: 'css-tokens', path: 'src/tokens.css' },
    ]);
  });
});
