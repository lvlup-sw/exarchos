/** Compact event: one per tool call */
export interface SessionToolEvent {
  readonly t: 'tool';
  readonly ts: string;
  readonly tool: string;
  readonly cat: 'native' | 'mcp_remit' | 'mcp_other';
  readonly inB: number;
  readonly outB: number;
  readonly files?: readonly string[];
  readonly dur?: number;
  readonly sid: string;
  readonly wid?: string;
  /** The string `action` of the call input. Only the event of a Remit call carries it. */
  readonly action?: string;
  /**
   * The workflow of the call. It is the first string among the input fields `featureId`, `streamId`, `stream` and `workflowId`.
   * Only the event of a Remit call carries it.
   */
  readonly featureId?: string;
  /**
   * Set when the result has `is_error: true`, or when its content parses as an envelope with `success: false`.
   * A call with no result is not failed. Only the event of a Remit call carries it.
   */
  readonly failed?: true;
  /** The `id` of the `tool_use` block. Only the event of a Remit call carries it. */
  readonly toolUseId?: string;
}

/** Identifies the transcript being counted. */
export interface SessionMetadata {
  readonly sessionId: string;
  readonly workflowId?: string;
}
