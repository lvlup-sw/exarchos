const HOST_PRIMITIVE = /\b(?:TeammateIdle|SubagentStart|SubagentStop|TaskOutput|TaskList|TaskUpdate|SendMessage|TeamCreate|TeamDelete|agentId)\b/;
const RENDER_SYNTAX = /\{\{[A-Z][A-Z0-9_]*(?:\s|\}\})|<!--\s*\/?requires[:\s]|runtime:claude-only/;

/** Keep host API names and per-harness rendering directives out of shared skills. */
export function assertPortableSkill(body: string, source: string): void {
  for (const [index, line] of body.split('\n').entries()) {
    const incompatible = RENDER_SYNTAX.exec(line) ?? HOST_PRIMITIVE.exec(line);
    if (incompatible) {
      throw new Error(`[build:skills] ${source}:${index + 1}: ${incompatible[0]} is harness-specific; use shared guidance`);
    }
  }
}
