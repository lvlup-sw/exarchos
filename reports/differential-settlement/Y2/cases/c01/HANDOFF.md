# fix(mcp): Give MCP sessions a read-only grant unless --operator

Each MCP session got the local operator grant of the process. The reviewer agent is read-only, but it named the shared `exarchos` server. Its session could append events, merge branches and run project commands. A prompt in a diff under review could steer it.

The tests in (a link) prove the defect and this fix.
