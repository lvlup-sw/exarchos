# fix(onboard): register exarchos mcp in Claude Code and delete the unused bundle copy

`exarchos onboard` and `exarchos doctor --fix` wrote a Claude Code MCP entry that runs `node ~/.claude/mcp-servers/exarchos-mcp.js`. Nothing installs that file, so the entry never starts. The doctor check reported Pass, because it looked only for the key. The `installBundle` exemption in reachable-controls, due on 2026-11-23, led to the trace.
