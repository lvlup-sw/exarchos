import type {
  SessionToolEvent,
  SessionMetadata,
} from './transcript-types.js';

const NATIVE_TOOLS = new Set([
  'Read', 'Write', 'Edit', 'Bash', 'Grep', 'Glob', 'Task', 'TodoWrite', 'TodoRead',
  'WebFetch', 'WebSearch', 'NotebookEdit', 'ToolSearch',
]);

function categorizeTool(toolName: string): 'native' | 'mcp_remit' | 'mcp_other' {
  if (NATIVE_TOOLS.has(toolName)) return 'native';
  if (toolName.startsWith('mcp__plugin_remit') || toolName.startsWith('mcp__remit')) return 'mcp_remit';
  return 'mcp_other';
}

function extractFilePaths(toolName: string, input: Record<string, unknown>): string[] {
  const paths: string[] = [];

  if (typeof input.file_path === 'string') {
    paths.push(input.file_path);
  }
  if (typeof input.path === 'string') {
    paths.push(input.path);
  }
  if (Array.isArray(input.file_paths)) {
    for (const fp of input.file_paths) {
      if (typeof fp === 'string') {
        paths.push(fp);
      }
    }
  }

  return [...new Set(paths)];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isContentArray(value: unknown): value is Array<Record<string, unknown>> {
  return Array.isArray(value) && value.every(isRecord);
}

interface ToolUseBlock {
  id: string;
  name: string;
  input: Record<string, unknown>;
  timestamp: string;
}

interface ToolResultBlock {
  toolUseId: string;
  content: string;
  /** The `is_error` flag of the `tool_result` block. */
  isError: boolean;
  /** The text that can hold the result envelope, from `envelopeTextOf`. */
  envelopeText: string | undefined;
}

/** The four fields that only the event of a Remit call carries. */
type RemitCallFields = Pick<SessionToolEvent, 'action' | 'featureId' | 'failed' | 'toolUseId'>;

/** The input fields that name the workflow of a Remit call, in their order of precedence. */
const WORKFLOW_INPUT_FIELDS: readonly string[] = ['featureId', 'streamId', 'stream', 'workflowId'];

/**
 * Returns the text of the result envelope. A string content is the envelope text as it is.
 * For a list, the envelope text is the text of its first text block.
 */
function envelopeTextOf(content: unknown): string | undefined {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return undefined;
  const parts: readonly unknown[] = content;
  for (const part of parts) {
    if (isRecord(part) && part.type === 'text') {
      return typeof part.text === 'string' ? part.text : undefined;
    }
  }
  return undefined;
}

/** Returns true when the result has `is_error: true`, or when its envelope text parses as an envelope with `success: false`. */
function isFailedResult(result: ToolResultBlock): boolean {
  if (result.isError) return true;
  if (result.envelopeText === undefined) return false;
  try {
    const envelope: unknown = JSON.parse(result.envelopeText);
    return isRecord(envelope) && envelope.success === false;
  } catch {
    return false;
  }
}

/** Returns the first string among the workflow fields of the input, or `undefined` when no such field holds a string. */
function workflowOf(input: Record<string, unknown>): string | undefined {
  for (const field of WORKFLOW_INPUT_FIELDS) {
    const value = input[field];
    if (typeof value === 'string') return value;
  }
  return undefined;
}

/** Builds the four fields of the event of a Remit call. A call with no result is not failed. */
function remitCallFields(toolUse: ToolUseBlock, result: ToolResultBlock | undefined): RemitCallFields {
  const action = toolUse.input.action;
  const featureId = workflowOf(toolUse.input);
  const failed = result !== undefined && isFailedResult(result);
  return {
    ...(typeof action === 'string' ? { action } : {}),
    ...(featureId !== undefined ? { featureId } : {}),
    ...(failed ? { failed: true } : {}),
    toolUseId: toolUse.id,
  };
}

export function extractToolCalls(lines: unknown[], metadata: SessionMetadata): SessionToolEvent[] {
  const toolUses: ToolUseBlock[] = [];
  const toolResults = new Map<string, ToolResultBlock>();

  for (const line of lines) {
    if (!isRecord(line)) continue;

    const type = line.type as string | undefined;
    const message = isRecord(line.message) ? line.message : undefined;
    if (!message) continue;

    const content = isContentArray(message.content) ? message.content : undefined;
    if (!content) continue;

    const timestamp = typeof line.timestamp === 'string' ? line.timestamp : '';

    if (type === 'assistant') {
      for (const block of content) {
        if (block.type === 'tool_use' && typeof block.id === 'string' && typeof block.name === 'string') {
          toolUses.push({
            id: block.id,
            name: block.name,
            input: isRecord(block.input) ? block.input : {},
            timestamp,
          });
        }
      }
    } else if (type === 'user') {
      for (const block of content) {
        if (block.type === 'tool_result' && typeof block.tool_use_id === 'string') {
          const resultContent = typeof block.content === 'string'
            ? block.content
            : JSON.stringify(block.content ?? '');
          toolResults.set(block.tool_use_id, {
            toolUseId: block.tool_use_id,
            content: resultContent,
            isError: block.is_error === true,
            envelopeText: envelopeTextOf(block.content),
          });
        }
      }
    }
  }

  const events: SessionToolEvent[] = [];
  for (const tu of toolUses) {
    const result = toolResults.get(tu.id);
    const inputBytes = JSON.stringify(tu.input).length;
    const outputBytes = result ? result.content.length : 0;
    const filePaths = extractFilePaths(tu.name, tu.input);
    const category = categorizeTool(tu.name);

    const event: SessionToolEvent = {
      t: 'tool',
      ts: tu.timestamp,
      tool: tu.name,
      cat: category,
      inB: inputBytes,
      outB: outputBytes,
      sid: metadata.sessionId,
      ...(metadata.workflowId ? { wid: metadata.workflowId } : {}),
      ...(filePaths.length > 0 ? { files: filePaths } : {}),
      ...(category === 'mcp_remit' ? remitCallFields(tu, result) : {}),
    };
    events.push(event);
  }

  return events;
}
