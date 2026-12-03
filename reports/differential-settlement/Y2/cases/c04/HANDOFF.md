# fix(init): Write the local exarchos mcp launch for Cursor and Copilot

Onboard and `doctor --fix` wrote `npx -y` with an unversioned package as the exarchos entry in `.cursor/mcp.json` and `.vscode/mcp.json`. The editor runs that command when it loads the project. Thus it installed and ran the current registry release of that package.

The tests in [(a reference)]((a link)) prove the fix.
