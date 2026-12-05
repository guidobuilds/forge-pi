# Install

## Requirements

- Node.js >= 22.19.0
- Pi coding agent, pinned and tested against 1.8.0

## Install the package

```bash
pi install npm:@guidubuilds/forge-pi
```

Local development:

```bash
npm install
npm run build
pi install ./path/to/forge-pi
```

## Activate

Run `/forge` in the project session. The root is restricted to routing tools; all file work goes to subagents.

## Optional Forge receipts

The evidence bridge shells out to the `forge-ai` CLI when it is available. If it is not installed, evidence tools return a typed not-found error; the rest of the plugin still works.
