# Lean standalone edition

This fork starts from the published `v0.1.201` tag. The ordinary standalone team, chats, private files, private previews, routines, memory, mobile pairing and provider sign-in remain.

The lean path does not mount the built-in browser, agents' desktop tools, phone automation or Data engine for ordinary turns. Retirement checks refuse the corresponding APIs and public publishing endpoints, including legacy callers. The chat side panel is Files; private app previews and local saved apps remain, but public sharing/hosting is not offered there. Old Data and publishing messages can display as history without interactive controls; this change does not purge old databases, messages or already-published remote sites. The standalone npm package omits the DuckDB dependency and the retired phone/Data/Netlify skills. Some upstream implementation modules, data formats and fixtures remain for source compatibility; this is not a claim that every legacy source file was deleted or that Docker and Electron packaging have been requalified.

The default Codex path sends compact, name-preserving tool advertisements. On Pi, OpenMausBot tools start inactive except the discovery guide and any existing bridge tools. Use `agents_workflow_guide` with `topic=find` to find a tool, or `topic=tool` to load its full schema under the original direct name for that turn. The real call still goes through its original server handler. Native Pi tools and other MCP servers are unchanged; explicit tool selections retain the upstream authorization path. A separate [opt-in Playwright VM skill](examples/playwright-vm/SKILL.md) avoids installing a built-in browser or adding its playbook to every bot's prompt.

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

## Pi provider-boundary benchmark

Run `OMB_PI_FIXTURE_CLI=/absolute/path/to/pi node --experimental-strip-types scripts/measure-lean-pi.ts --check` with Pi 1.9.1. The test uses a new fixture account directory, synthetic credential, and loopback-only provider. Set `OMB_PI_INSTALLED_ROOT` to exercise a built npm install instead of source. To reproduce the original comparison, copy the test script to the stock `v0.1.201` worktree and run without `--check`. We also ran both sides with outbound networking disabled except loopback.

| Fresh Pi provider request | Stock | Clean npm install |
| --- | ---: | ---: |
| Initial text, including Pi's own system text (excluding “Hi”) | 25,858 bytes | 6,557 bytes |
| Initial tool definitions | 81,469 bytes | 4,231 bytes |
| Total | 107,327 bytes | 10,788 bytes |
| OpenMausBot declarations | 55 | 1 |

The lean total was 89.9% smaller in the matched fixture. The full automation schema was activated under its original native name without repeating it in the lookup result; the next user turn started lean again. These are measured provider-request components, not a live model’s token count or a guarantee for conversations with extra skills, history, or tools.

## Task-specific automation guides

Use `workflow_guide` with `topic=automations` and one `action` (e.g. `pause` or `schedule`). Omitting `action` returns a short menu; `reference` explicitly requests the full manual. On the unscoped Pi path, a named action loads only the OpenMausBot tools needed for that action, under their original names, without executing them. A plain `topic=tool` request on that path returns a short loading receipt; the next provider call carries the full native schema. Engines that still need somebody to read a full schema from the guide keep that fallback.

`OMB_PI_FIXTURE_CLI=/absolute/path/to/pi node --experimental-strip-types scripts/measure-pi-automation.ts` tests an actual fixture reminder pause and read-back with Pi 1.9.1 against a scripted loopback provider. To reproduce the old behavior, run the same script in a worktree at `6c86d7904` with `--before`. No live credentials or provider quota were used.

| Pause-reminder fixture | Previous guide | Action-specific guide |
| --- | ---: | ---: |
| Guide reply | 2,949 bytes | 346 bytes |
| Model requests | 7 | 5 |
| Total provider-request JSON across the task | 163,719 bytes | 97,372 bytes |

Both runs actually paused the reminder and verified it. The newer scripted route sent 40.5% less cumulative request JSON; this is not a live billing or model-quality measurement.
