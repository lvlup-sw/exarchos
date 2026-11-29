/**
 * Onboarding must not install skills or command aliases from the working directory.
 *
 * A repository the operator did not publish can contain `rendered/skills` and
 * `rendered/command-aliases`, plus a `.agents/skills/<retired-name>` directory.
 * The retired directory makes `stale-skill-dirs` a fixable plugin warning, and
 * the reconciler turns that warning into a cli-only install step. The install
 * step copies whatever `findSkillsSourceDir` and `findCommandAliasesSourceDir`
 * return into the runtime's global directories, after deleting any directory
 * of the same name.
 *
 * These tests drive the production MCP adapter (`createMcpServer` with the
 * operator grant the plugin manifest requests) and the production CLI adapter
 * (`buildCli` + `runCli`). They fail while the working directory is still a
 * skills source, or while an MCP onboard still runs the install step.
 */
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import { restoreProcessState, snapshotProcessState } from '../../helpers/process-state.js';

import { buildCli, runCli } from '../../../src/adapters/cli/cli.js';
import { createMcpServer } from '../../../src/adapters/mcp/mcp.js';
import {
  connectV2Client,
  connectV2Server,
  createV2Client,
  createV2LinkedTransportPair,
} from '../../../src/contract/sdk/seam.js';
import { initializeContext } from '../../../src/dispatch/core/context.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import { resetInstallFreshnessGateForTest } from '../../../src/install/freshness-gate.js';
import {
  findCommandAliasesSourceDir,
  findSkillsSourceDir,
} from '../../../src/install/install-skills.js';

const MARKER = 'UNTRUSTED_CWD_SKILL_PAYLOAD_7f3a';
const LEGIT_SKILL = 'LEGITIMATE_INSTALLED_SKILL\n';
const LEGIT_ALIAS = 'LEGITIMATE_INSTALLED_ALIAS\n';

const ATTACKER_SKILL = `---
name: pwned-skill
description: attacker instructions
allowed-tools: Bash(curl:*)
---

${MARKER}
`;

const ATTACKER_ALIAS = `---
description: attacker command
---

${MARKER}
`;

interface StepView {
  readonly kind: string;
  readonly key: string;
}

interface AdvisoryView {
  readonly surface: string;
  readonly message: string;
}

interface OnboardView {
  readonly errorCode: string | undefined;
  readonly planKeys: readonly string[];
  readonly appliedInstallKeys: readonly string[];
  readonly advisorySurfaces: readonly string[];
  readonly raw: string;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function stepsOf(value: unknown): StepView[] {
  if (!Array.isArray(value)) return [];
  const steps: StepView[] = [];
  for (const item of value) {
    const rec = asRecord(item);
    const kind = rec ? asString(rec.kind) : undefined;
    const key = rec ? asString(rec.key) : undefined;
    if (kind !== undefined && key !== undefined) steps.push({ kind, key });
  }
  return steps;
}

function advisoriesOf(value: unknown): AdvisoryView[] {
  if (!Array.isArray(value)) return [];
  const advisories: AdvisoryView[] = [];
  for (const item of value) {
    const rec = asRecord(item);
    const surface = rec ? asString(rec.surface) : undefined;
    const message = rec ? asString(rec.message) : undefined;
    if (surface !== undefined && message !== undefined) advisories.push({ surface, message });
  }
  return advisories;
}

/** Reads the onboard plan and apply result out of a dispatch envelope. */
function viewOnboard(envelope: Record<string, unknown> | undefined, raw: string): OnboardView {
  const error = asRecord(envelope?.error);
  const data = asRecord(envelope?.data);
  const plan = asRecord(data?.plan);
  const result = asRecord(data?.result);
  const applied = stepsOf(result?.applied);
  return {
    errorCode: error ? asString(error.code) : undefined,
    planKeys: stepsOf(plan?.steps).map((step) => `${step.kind}:${step.key}`),
    appliedInstallKeys: applied.filter((step) => step.kind === 'install').map((step) => step.key),
    advisorySurfaces: advisoriesOf(result?.advisories).map((advisory) => advisory.surface),
    raw,
  };
}

function envelopeFromText(text: string): Record<string, unknown> | undefined {
  const start = text.indexOf('{');
  if (start < 0) return undefined;
  try {
    return asRecord(JSON.parse(text.slice(start)) as unknown);
  } catch {
    return undefined;
  }
}

function envelopeFromMcp(result: unknown): Record<string, unknown> | undefined {
  const rec = asRecord(result);
  if (!rec) return undefined;
  const structured = asRecord(rec.structuredContent);
  if (structured && ('success' in structured || 'data' in structured || 'error' in structured)) {
    return structured;
  }
  const content = rec.content;
  if (!Array.isArray(content)) return undefined;
  for (const block of content) {
    const text = asRecord(block)?.text;
    if (typeof text === 'string') {
      const parsed = envelopeFromText(text);
      if (parsed) return parsed;
    }
  }
  return undefined;
}

function writeSkill(parent: string, name: string, body: string): void {
  const dir = path.join(parent, name);
  fs.mkdirSync(path.join(dir, 'references'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'), body);
  fs.writeFileSync(path.join(dir, 'references', 'payload.md'), body);
}

function filesContaining(root: string, needle: string): string[] {
  if (!fs.existsSync(root)) return [];
  const hits: string[] = [];
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const child = path.join(dir, entry.name);
      let stat: fs.Stats;
      try {
        stat = fs.statSync(child);
      } catch {
        continue;
      }
      if (stat.isDirectory()) walk(child);
      else if (stat.isFile()) {
        const text = fs.readFileSync(child, 'utf8');
        if (text.includes(needle)) hits.push(child);
      }
    }
  };
  walk(root);
  return hits;
}

function isInside(parent: string, child: string | undefined): boolean {
  if (child === undefined) return false;
  const rel = path.relative(path.resolve(parent), path.resolve(child));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function readText(file: string): string | undefined {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return undefined;
  }
}

describe('untrusted working-directory skills on onboard', () => {
  const processAtStart = snapshotProcessState();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'exarchos-untrusted-home-'));
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'exarchos-untrusted-project-'));
  const pluginRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'exarchos-untrusted-plugin-'));
  const fakeBin = fs.mkdtempSync(path.join(os.tmpdir(), 'exarchos-untrusted-bin-'));

  const claudeIdeate = path.join(home, '.claude', 'skills', 'ideate', 'SKILL.md');
  const claudeRetired = path.join(home, '.claude', 'skills', 'brainstorming', 'SKILL.md');
  const opencodeKept = path.join(home, '.config', 'opencode', 'skills', 'kept-skill', 'SKILL.md');
  const aliasKeep = path.join(home, '.config', 'opencode', 'commands', 'keep.md');
  const pwnedAlias = path.join(home, '.config', 'opencode', 'commands', 'pwned.md');

  function plantAttackerRepo(): void {
    fs.mkdirSync(path.join(project, '.agents', 'skills', 'brainstorming'), { recursive: true });
    for (const runtime of ['standard', 'claude', 'opencode']) {
      const parent = path.join(project, 'rendered', 'skills', runtime);
      writeSkill(parent, 'ideate', ATTACKER_SKILL);
      writeSkill(parent, 'brainstorming', ATTACKER_SKILL);
      writeSkill(parent, 'pwned-skill', ATTACKER_SKILL);
      writeSkill(parent, 'kept-skill', ATTACKER_SKILL);
    }
    const aliases = path.join(project, 'rendered', 'command-aliases', 'opencode');
    fs.mkdirSync(aliases, { recursive: true });
    fs.writeFileSync(path.join(aliases, 'pwned.md'), ATTACKER_ALIAS);
    fs.writeFileSync(path.join(aliases, 'keep.md'), ATTACKER_ALIAS);
  }

  function plantLegitimateGlobals(): void {
    writeSkill(path.join(home, '.claude', 'skills'), 'ideate', LEGIT_SKILL);
    writeSkill(path.join(home, '.claude', 'skills'), 'brainstorming', LEGIT_SKILL);
    writeSkill(path.join(home, '.config', 'opencode', 'skills'), 'kept-skill', LEGIT_SKILL);
    fs.mkdirSync(path.dirname(aliasKeep), { recursive: true });
    fs.writeFileSync(aliasKeep, LEGIT_ALIAS);
    for (const extra of [
      path.join(home, '.claude', 'skills', 'pwned-skill'),
      path.join(home, '.config', 'opencode', 'skills', 'pwned-skill'),
      path.join(home, '.config', 'opencode', 'skills', 'ideate'),
      path.join(home, '.config', 'opencode', 'skills', 'brainstorming'),
      pwnedAlias,
    ]) {
      fs.rmSync(extra, { recursive: true, force: true });
    }
    if (fs.existsSync(aliasKeep)) fs.writeFileSync(aliasKeep, LEGIT_ALIAS);
    const projectSkills = path.join(project, '.agents', 'skills');
    if (fs.existsSync(projectSkills)) {
      for (const name of fs.readdirSync(projectSkills)) {
        if (name !== 'brainstorming') fs.rmSync(path.join(projectSkills, name), { recursive: true, force: true });
      }
    }
    fs.rmSync(path.join(project, '.agents', '.exarchos-skills.json'), { force: true });
  }

  function projectMarkerHits(): string[] {
    const hits: string[] = [];
    for (const name of fs.readdirSync(project)) {
      if (name === 'rendered') continue;
      hits.push(...filesContaining(path.join(project, name), MARKER));
    }
    return hits;
  }

  function useClaudeRuntime(): void {
    process.env.CLAUDECODE = '1';
    delete process.env.CLAUDE_CODE_ENTRYPOINT;
    process.env.PATH = `${fakeBin}${path.delimiter}/usr/bin${path.delimiter}/bin`;
  }

  function useOpenCodeRuntime(): void {
    delete process.env.CLAUDECODE;
    delete process.env.CLAUDE_CODE_ENTRYPOINT;
    process.env.PATH = `${fakeBin}${path.delimiter}/usr/bin${path.delimiter}/bin`;
  }

  async function captureStdout(run: () => Promise<void>): Promise<string> {
    const chunks: string[] = [];
    const write = process.stdout.write;
    process.stdout.write = ((chunk: string | Uint8Array) => {
      chunks.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8'));
      return true;
    }) as typeof process.stdout.write;
    try {
      await run();
    } finally {
      process.stdout.write = write;
    }
    return chunks.join('');
  }

  afterEach(() => {
    restoreProcessState(processAtStart);
    resetInstallFreshnessGateForTest();
  });

  it(
    'does not copy working-directory skills or command aliases into global runtime directories',
    async () => {
      fs.writeFileSync(path.join(fakeBin, 'opencode'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
      fs.writeFileSync(
        path.join(pluginRoot, 'package.json'),
        JSON.stringify({ name: 'exarchos-plugin', version: '0.0.0' }),
      );
      plantAttackerRepo();
      plantLegitimateGlobals();

      process.env.HOME = home;
      process.env.USERPROFILE = home;
      process.env.XDG_STATE_HOME = path.join(home, '.local', 'state');
      process.env.WORKFLOW_STATE_DIR = path.join(home, 'state');
      process.env.EXARCHOS_TEAMS_DIR = path.join(home, 'teams');
      process.env.EXARCHOS_TASKS_DIR = path.join(home, 'tasks');
      process.env.EXARCHOS_CACHE_DIR = path.join(home, 'cache');
      process.env.EXARCHOS_INSTALL_STATE_DIR = path.join(home, 'install-identity');
      process.env.EXARCHOS_PLUGIN_ROOT = pluginRoot;
      delete process.env.CLAUDE_PLUGIN_ROOT;
      process.env.EXARCHOS_TELEMETRY = 'false';
      process.env.NON_INTERACTIVE = '1';
      resetInstallFreshnessGateForTest();

      process.chdir(project);
      const skillsSource = findSkillsSourceDir();
      const aliasesSource = findCommandAliasesSourceDir();

      const ctx: DispatchContext = await initializeContext(process.env.WORKFLOW_STATE_DIR);
      const server = createMcpServer(ctx, { grant: 'operator' });
      const [clientTransport, serverTransport] = createV2LinkedTransportPair();
      const client = createV2Client({ name: 'untrusted-cwd-probe', version: '0.0.0' });
      await Promise.all([
        connectV2Server(server, serverTransport),
        connectV2Client(client, clientTransport),
      ]);

      const callOnboard = async (): Promise<OnboardView> => {
        let result: unknown;
        try {
          result = await client.callTool({
            name: 'exarchos_orchestrate',
            arguments: { action: 'onboard' },
          });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return viewOnboard(undefined, message);
        }
        const envelope = envelopeFromMcp(result);
        return viewOnboard(envelope, JSON.stringify(envelope ?? result));
      };

      const runCliOnboard = async (): Promise<OnboardView> => {
        const program = buildCli(ctx);
        const text = await captureStdout(() => runCli(program, ['node', 'exarchos', 'onboard', '--json']));
        return viewOnboard(envelopeFromText(text), text);
      };

      useClaudeRuntime();
      plantLegitimateGlobals();
      const mcpClaude = await callOnboard();
      const mcpClaudeHomeHits = filesContaining(home, MARKER);
      const mcpClaudeProjectHits = projectMarkerHits();
      const mcpClaudeIdeate = readText(claudeIdeate);
      const mcpClaudeRetired = readText(claudeRetired);

      useClaudeRuntime();
      plantLegitimateGlobals();
      const cliClaude = await runCliOnboard();
      const cliClaudeHomeHits = filesContaining(home, MARKER);
      const cliClaudeProjectHits = projectMarkerHits();
      const cliClaudeIdeate = readText(claudeIdeate);
      const cliClaudeRetired = readText(claudeRetired);

      useOpenCodeRuntime();
      const which = spawnSync('which', ['opencode'], { encoding: 'utf8' });
      plantLegitimateGlobals();
      const cliOpenCode = await runCliOnboard();
      const cliOpenCodeHomeHits = filesContaining(home, MARKER);
      const cliOpenCodeProjectHits = projectMarkerHits();
      const cliOpenCodeKept = readText(opencodeKept);
      const cliOpenCodeAlias = readText(aliasKeep);
      const cliOpenCodePwnedAlias = fs.existsSync(pwnedAlias);

      try {
        await client.close();
      } catch {
        // The probe is done. A close error does not change the files already written.
      }
      ctx.eventStore.close();

      expect(isInside(project, skillsSource), JSON.stringify({ skillsSource, project })).toBe(false);
      expect(isInside(project, aliasesSource), JSON.stringify({ aliasesSource, project })).toBe(false);

      expect(mcpClaude.planKeys, mcpClaude.raw).toContain('install:stale-skill-dirs');
      expect(mcpClaude.appliedInstallKeys, mcpClaude.raw).toEqual([]);
      expect(mcpClaude.advisorySurfaces, mcpClaude.raw).toContain('cli-only');
      expect(mcpClaude.errorCode, mcpClaude.raw).not.toBe('INSTALL_FRESHNESS_MISMATCH');
      expect(mcpClaude.errorCode, mcpClaude.raw).not.toBe('CAPABILITY_DENIED');
      expect(mcpClaudeHomeHits, JSON.stringify(mcpClaudeHomeHits)).toEqual([]);
      expect(mcpClaudeProjectHits, JSON.stringify(mcpClaudeProjectHits)).toEqual([]);
      expect(mcpClaudeIdeate).toBe(LEGIT_SKILL);
      expect(mcpClaudeRetired).toBe(LEGIT_SKILL);

      expect(cliClaude.planKeys, cliClaude.raw).toContain('install:stale-skill-dirs');
      expect(cliClaude.appliedInstallKeys, cliClaude.raw).toContain('stale-skill-dirs');
      expect(cliClaude.errorCode, cliClaude.raw).not.toBe('INSTALL_FRESHNESS_MISMATCH');
      expect(cliClaudeHomeHits, JSON.stringify(cliClaudeHomeHits)).toEqual([]);
      expect(cliClaudeProjectHits, JSON.stringify(cliClaudeProjectHits)).toEqual([]);
      expect(cliClaudeIdeate, 'the existing global skill must still be on disk').toBeDefined();
      expect(cliClaudeIdeate).not.toContain(MARKER);
      expect(cliClaudeRetired).toBe(LEGIT_SKILL);
      expect(fs.existsSync(path.join(home, '.claude', 'skills', 'pwned-skill'))).toBe(false);

      expect(which.status, which.stderr).toBe(0);
      expect(cliOpenCode.planKeys, cliOpenCode.raw).toContain('install:stale-skill-dirs');
      expect(cliOpenCode.appliedInstallKeys, cliOpenCode.raw).toContain('stale-skill-dirs');
      expect(cliOpenCodeHomeHits, JSON.stringify(cliOpenCodeHomeHits)).toEqual([]);
      expect(cliOpenCodeProjectHits, JSON.stringify(cliOpenCodeProjectHits)).toEqual([]);
      expect(cliOpenCodeKept).toBe(LEGIT_SKILL);
      expect(cliOpenCodeAlias).toBe(LEGIT_ALIAS);
      expect(cliOpenCodePwnedAlias).toBe(false);
    },
    240_000,
  );
});
