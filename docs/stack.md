# Stack

Forge is the orchestration and guardrail layer. The rest of the stack is composed from Pi packages.

## Web and MCP

- `pi-web-access` for web search, URL fetching, GitHub, PDF and video context.
- `pi-mcp-adapter` when you need OAuth/stdio/HTTP MCP servers.
- Configure project servers in `.pi/mcp.json` or user servers in `~/.pi/agent/mcp.json`.

## Code intelligence

- `pi-lens` for LSP, linters, formatters and typecheck feedback.

## Memory and usage

- Do not bundle a memory plugin. Install **Engram** separately.
- Install `pi-usage` for usage, limits and cost visibility.

## Optional UX and isolation

- `@juicesharp/rpiv-ask-user-question`, `@juicesharp/rpiv-todo`, `@plannotator/pi-extension`.
- `pi-permission-system`, Gondolin or `pi-deltabox` when you need stronger isolation.
