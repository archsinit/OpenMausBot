# Lean standalone edition

This fork starts from the published `v0.1.201` tag. The ordinary standalone team, chats, private files, private previews, routines, memory, mobile pairing and provider sign-in remain.

The lean path does not mount the built-in browser, agents' desktop tools, phone automation or Data engine for ordinary turns. Retirement checks refuse the corresponding APIs and public publishing endpoints, including legacy callers. The chat side panel is Files; private app previews and local saved apps remain, but public sharing/hosting is not offered there. Old Data and publishing messages can display as history without interactive controls; this change does not purge old databases, messages or already-published remote sites. The standalone npm package omits the DuckDB dependency and the retired phone/Data/Netlify skills. Some upstream implementation modules, data formats and fixtures remain for source compatibility; this is not a claim that every legacy source file was deleted or that Docker and Electron packaging have been requalified.

The default Codex path sends compact, name-preserving tool advertisements. Read `workflow_guide` for a requested workflow or a tool's original description and schema. The tool's real call still uses its original name and server handler. Scoped Codex turns retain their upstream advertisement and authorization path; a schema lookup does not grant or execute tools. A separate [opt-in Playwright VM skill](examples/playwright-vm/SKILL.md) avoids installing a built-in browser or adding its playbook to every bot's prompt.

## Reproduce the budget

Use Node 24 and pinned pnpm, then run:

```sh
pnpm install --frozen-lockfile
node --experimental-strip-types scripts/measure-lean-codex.ts --check
```

The script creates a disposable (no real sign-in) app fixture, sends a new Codex bot a short message, waits for completion and counts the normalized developer instructions and extra first-turn text plus the actual MCP tool lists loaded by the fake Codex app server. The stock comparison uses the identical fixture and measurement instrumentation on upstream `v0.1.201`. It does not measure provider-owned instructions, real Codex serialization, conversation/user-authored context beyond the fixture, non-default configurations or billable tokens. The check enforces at most 20% of the stock fixture's 100,284 app bytes.

| App-supplied bytes | Stock | Clean npm install |
| --- | ---: | ---: |
| Developer instructions + extra first-turn text | 23,760 | 4,212 |
| Initial MCP lists | 76,524 | 14,272 |
| Total | 100,284 | 18,484 |

The installed fixture settled the mock Codex turn and verified HTTP 410 on the browser, desktop, Data and public-app endpoints. Type checking, server and web builds, and 74 targeted tests passed. A separate Playwright CLI smoke opened the installed app in a dedicated VM Chromium tab and verified that the local-pairing UI rendered. No live provider credentials or quota were used.
