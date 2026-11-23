# Maintaining the context-optimized fork

See [our fork-only change inventory](fork-changes.md) for the current customizations, repair status and source locations.

This branch preserves upstream features and permissions except the user's explicit removal of built-in phone automation. USB/ADB and paired-device PHONE_* tools, their mounts, automatic phone-control/location/link instructions and bundled phone-harness skill are disabled/removed. Retained flags, grants, capabilities and stale calls must not reactivate them. Mobile chat, pairing, push, secure credential approvals and stored phone records remain. This is not a blanket ban on independent authorized connections or a purge of authored phone-related facts; see [the removal record](phone-automation-removal.md).

All other context changes concern instruction text and declarations, not feature retirement or generic replacements for tool execution. Data/DuckDB, browser/desktop automation, validation and safety repairs remain intact.

## Small integration seams

| Area | Isolated implementation | Integration |
| --- | --- | --- |
| Brief shared core and guide selection | `server/concise-context-core.ts`, `server/indexed-context.ts`, `server/indexed-docs-skill.ts`, `server/prompt-guides/` | One indexed-only pass in `buildSystemPrompt`; original default exports stay intact; exact known app-help routing table offloads only while its mounted source remains readable and matching |
| Compatibility recognition | `server/prompt-baselines.ts`, `server/prompt-stock-0166.ts`, exact reviewed aliases in `server/indexed-context.ts`/`server/prompt-stock-0177.ts` | Frozen original/reviewed text plus exact167Full access,173shell/trigger/app-help and177sign-in/Chrome-hold variants, separate from brief model-facing guides |
| Memory/file guidance | `server/workspace-context.ts` | Guided options in file/memory prompts; preserve upstream memory rules/volatile notes split across preview, direct and room assembly |
| Screen selection and own-computer routing | `server/surface-context.ts` | One guided-only pass; unknown notes, selected targets and actual bot IDs remain |
| Collaboration procedures | Brief coordination guides and exact-paragraph compaction | Optional guided mode; original identity/authority facts and complete rosters remain |
| Pi tool declarations | `server/drivers/pi-tool-discovery.ts` | Register original MCP/ask-user definitions through a small adapter and finish discovery |
| Native tool-description prose | `server/drivers/pi-native-prose.ts` | Final provider-payload hook, exact recognized stock schemas only |
| Native Pi base instructions | `server/drivers/pi-system-prompt.ts` | Documented `--system-prompt` option with a verified app-owned asset, never cwd-sensitive prose; operator SYSTEM files take precedence |

Relative file references must resolve against the native cwd; memory may refer to Files.shared only when its actual private root matches that supplied file root. Preview and cross-tenant roots stay explicit.

The guide catalog is copied by the existing server bundler. npm, Electron and Docker already copy that server tree. No new user setting, permission grant or filesystem mount is introduced.

## Fail conservatively across updates

- Only recognized application prose is compacted. Changed/unknown paragraphs and trailing runtime facts pass through unchanged. Memory/file templates use fingerprints after replacing only their dynamic path JSON; an unknown template stays fully inline.
- Person-authored soul, rules, profile, factual memory, topic indexes, team/room data, secret-name availability, active assignments/events and authorization boundaries are not candidates for wholesale removal.
- Unchanged default/full prompts retain upstream byte fingerprints via internal recognition baselines. Intentional automation-policy changes allow Playwright/SSH/other methods in both full and indexed prompts; their targeted tests check the new policy. Frozen originals remain available solely for compatibility recognition. Model-facing guides are separately rewritten and checked for required steps, constraints and a 1,400-character-per-file budget. Do not blindly refresh either contract.
- Missing readers, excluded scopes, confinement or an incomplete/empty catalog keep the legacy inline fallback. A deployment must ship the complete brief catalog. Unknown/new upstream instructions can remain longer until reviewed; user-authored facts are never rewritten to fit a budget.
- Pi defers declarations only when the required extension APIs exist. Older APIs retain eager registration. Unsupported scope enforcement fails closed, not open. Other engines keep their original tool-exposure behavior.
- Unknown/custom native tool prose and schema constraints are preserved. Operator `SYSTEM.md`, project context, skills, extensions and appended policies are not disabled.

## Tool discovery contract

The initial standard Pi loadout is `read`, `bash`, `edit`, `write`, `search_tools` (a collision-safe name is used if needed). All retained original permitted tools remain registered; retired built-in phone tools are not mounted or discoverable. Discovery activates at most three matching original names/schemas per call and never executes their actions. Literal names take priority; repeated broad searches advance through inactive matches so ambiguous tools are not stranded. Exact case-sensitive names remain distinguishable. Original tool callbacks and approval/scope checks run when invoked.

Loaded declarations remain available during the run; using more capabilities can naturally grow context. Existing conversation history and actual authored content are not deleted to meet a size target.

## Updating upstream

Keep the [fork-only change inventory](fork-changes.md) and [fresh-request overhead ledger](prompt-overhead-history.md) current. Record intentional source/policy/repair differences separately from upstream features, and use measured candidate/installed results with component breakdowns and comparison limits.

1. Merge upstream into this branch, not the old feature-removal branch. Preserve the explicit phone-only retirement and its effective capability/RPC/job fences; audit new phone mounts, skills and protocol paths so upstream cannot silently restore them. Do not import the older branch's unrelated browser/desktop/Data removals or alter other capability registries.
2. Run prompt/default-output fingerprints, brief-guide semantic/length contracts, unknown-prose passthrough, memory/fact preservation, reader fallback, scope, discovery completeness and approval tests. A larger fallback prompt is safer than silently dropping new upstream policy.
3. Review new upstream instructions before updating compatibility baselines, brief guides or fingerprints. Retain mandatory safety inline; offload procedures, not new permission rules or actual user data.
4. Build the server and run the isolated packaged smoke. Check both root and nested MCP entry points can load the complete resource tree without repository dependencies.
5. Qualify the installed Pi version offline: first declarations, original-schema activation/callback, ambiguous/exact discovery, custom/host approvals, and scope denial. Runtime SDK qualification currently covers Pi1.5.2;177 additionally checks original changed schemas, native shell bounds and operator resources. Persistent native sessions remain unqualified. Mocks alone do not qualify a future SDK.
6. Capture the complete provider-built JSON in matched disposable fixtures using synthetic credentials and blocked provider transport. Place the exiting observer **last**, after payload-transform hooks. Count native instructions, nested tool declarations, app prefix and framing, not just the app preview. Keep raw payloads and user data outside Git.
7. Commit before deployment; back up package/workspace, verify idle state, health, history/model preservation and installed guide readability, then repeat the capture at the installed path.

## 177 instruction/runtime boundaries

Keep Chrome's reviewed held-browser read-only allowlist inline. request_sign_in requires instruction/kind for the smallest blocked step, returns immediately, and resumes with done/skipped/expired; Done is unverified, so re-read. The short core grows1092→1229characters to retain this behavior without losing safety, with pending configuration approvals kept distinct.

Preserve explicit operator Pi SYSTEM/context/skills/extensions/settings at their original roots. New177 provider-folder isolation applies only to plain auth/model/connection profiles; unknown/operator configuration uses the original root, with Team/audience scopes checked first. Do not silently copy/relocate authored resources or drop unknown preferences. No-terminal hints describe native/app limitations, not a ban on custom/independent authorized tools; do not infer every shell is absent merely because the native one is missing.

## Release-specific repairs

The 0.1.167, 0.1.169 and 0.1.173 trials include bounded upstream correctness/security repairs, separately described in their trial records. These are not context-size optimizations: retain runtime grant revocation, team-file ownership/quota enforcement, descriptor-bound image-file confinement, MCP-aware team-setup revision checks, check-back cancellation/Stop semantics and immediate warm-session eviction, with isolated regressions. Do not remove permission checks to match upstream byte-for-byte.

## Limits

This is a maintained fork, not a guarantee of conflict-free merges. Unknown SDKs or new upstream prose may deliberately fall back to a larger prompt until reviewed. Native OS installers, real browser control and live provider quality are separate qualification gates; context tests must not exercise the user's live data. Built-in phone control is deliberately unavailable, not an unqualified retained feature.
