# Phone automation removal

## Scope and status

The user explicitly requested removal of the phone tool and its instructions. Implementation: `576184b0cf0284b87cdc3c9f8f271a44f1505b8d`, with final bundled-skill example cleanup `1e755f54397099fbe48104e704df3754fddc295c`. This sole intentional feature retirement originated on `integration/upstream-0.1.173`, not the older reduced-feature branch. **Now deployed with177/23ae89bc4 at the user's explicit request; main acceptance remains pending.** See the [177 deployment record](upstream-0.1.177-trial.md#authorized-production-deployment) for current installed checks; the173 source/artifact measurements below remain historical.

- Remove USB/ADB `phone` and paired-device `device` / `PHONE_*` integrations from preview, direct and room dispatch, irrespective of engine capabilities, retained grants, trigger words or `usbPhoneTakeover` settings.
- Do not inject phone-control, phone-place/location or withheld-phone guidance. Also intentionally omit the automatic legacy mobile-app `Phone link:` diagnostic/nag; this is an additional prose removal, not removal of mobile connectivity.
- Delete the three shipped `skills/phone-harness` assets. Ignore stale official phone-harness/phoneMcp/deviceMcp skill manifests when selecting/rendering instructions, even if stale capabilities are supplied. Remove phone control-surface examples from Pi search_tools guidance and the bundled verification-authoring skill.
- Refuse stale native/generic calls before ADB, resource claims, authorization callbacks, transport, job enqueueing/nudges or write activity. Device initialization/listing has no instructions/tools; keep explicit device refusal rather than falling through to computer tools. Effective API phone capabilities are false.
- Preserve the authenticated phone job protocol's idle **20-second long poll**, including abort, shutdown, replacement and revocation cleanup, but never deliver jobs. Lease is inactive; stale results are refused. No setting/environment switch re-enables automation.

Main seams: `server/index.ts`, `phone-automation.ts`, `phone-screen/flag.ts`, `drivers/phone-proxy.ts`, `harness-mcp-request.ts`, `harness/registry.ts`, `host/phones.ts`, `phones/{host,rpc,jobs}.ts`, `routes/phone-gate.ts`, and `skill-library.ts`.

## Preserved

Mobile chat, pairing, registration, relay, push/activity, secure credential approvals, session/owner/sign-in safeguards, phone records and stored grants remain. Explicitly requested phone-connectivity help and multi-device docs remain available. Authored profile/memory/skills and conversation history are not purged; they can still contain phone references. Legacy internal types/parsers and inactive implementation files remain for upstream compatibility, not as available agent tools.

Desktop/browser automation, Data/DuckDB, ordinary tools/helpers, all nine scoped safety repairs and independent authorized custom connections remain. This is not an OS-level ban on independently authorized SSH/Playwright/custom integrations or a blanket filter on phone words/AgentPhone contacts. Persisted phone settings/data are retained but cannot restore the built-in tools.

## Verification

Disposable fixtures, fake engines/devices and synthetic loopback providers only; network namespaces have only loopback, with namespace-root DAC overrides dropped where appropriate. No real provider/device/live-conversation tests.

| Completed check | Result |
| --- | --- |
| All changed test files except the monolithic index suite | 18 suites / 339 passed |
| Filtered index: direct/room absence, encrypted credential race, paired mobile desktop viewer | 4 passed / 342 unselected |
| Context/skills/discovery/guide contracts | 5 suites / 50 passed |
| S1–S9 and context/native preservation | 16 suites / 250 passed / 1 platform skip |
| Retained transport/mobile unit coverage | 8 suites / 466 passed |
| Mobile push/relay and own-MCP HTTP | 3 suites / 15 passed |
| Types, whole-project lint and whitespace | Passed |
| Frontend/server builds and isolated packaged smoke | Passed; all 14 spawned proxy paths resolve |
| Actual Pi 1.5.2 SDK, allowed original callback and scope-denied callback | Both cases passed; discovery performs no action, native metadata and original schema retained |

Runs overlap; do not sum as unique full-project coverage. The new runtime Pi extension hash is `ee519f9e122157b63b05d78bf685aec6361519450579a8760cdcac68c4addabd`; the search description changes its bundled bytes. Historical 173 qualification and its inherited trigger-schema representation exception remain recorded separately. Earlier in-progress typecheck/test failures were preserved and corrected, not counted as passes.

Private receipts: `/tmp/omb-no-phone-verification/`; changed test list in `final-changed-tests.txt`. The broader pre-existing 173 backend qualification gap/stall is still unresolved; these focused checks do not production-qualify the entire release.

## Artifact and complete-request measurements

The pre-removal 173 archive/captures in `upstream-0.1.173-trial.md` still contain phone automation and are historical. Historical phone-only173 archive: `/tmp/omb-no-phone-verification/openmausbot-0.1.173.tgz`, SHA-256 `2700907356dc9dfd140ea808566caa8dee7aa3a9e2b743be0cbf0064197b9975`; extracted candidate `/tmp/omb173-nophone02`, final source `1e755f543`. It contains no phone-harness assets; all 33 guides remain unchanged (21,957 characters, maximum 1,380). Direct probes of both packaged USB/device stdio entrypoints initialize without instructions, list zero tools and refuse stale calls.

Complete provider-built JSON minus only human text, actual Pi 1.5.2 / gpt-6.1-sol, frozen synthetic history/settings, observer last and blocked external transport:

| Matched local fixture | Before | Phone-free candidate | Change |
| --- | ---: | ---: | ---: |
| Ordinary Hi | 7,352 | 7,345 | −7 |
| Explicit app-help request | 12,635 | 12,628 | −7 |
| Hi with a synthetic paired Calendar-enabled phone and write grant | 8,278 | 7,345 | −933 |

Five initial tools throughout. Every case repeated twice; each pair equals after dropping only prompt_cache_key. Ordinary/app-help before→after payloads differ only in the equal-length package root and removal of the phone example from search_tools. Paired-phone app prefix falls 5,418→4,492 (−926); declarations fall 2,008→2,001 (−7). The phone-free paired request exactly equals its ordinary request despite retained phone registration/grants. None of these is an installed/production measurement. Local native cwd instructions are 384 characters, 13 longer than the earlier remote capture fixture's 371; do not compare local totals directly with historical candidate 7,339 or production 7,375.

Receipts: `final-receipt-v2.json`, `final-verify-v2.py` and private `capture-local/` under the verification directory. Authoritative capture stems: `phone-before-matched`, `phone-final-ordinary`, `phone-before-apphelp`, `phone-final-apphelp`, `phone-rich-before`, `phone-rich-final` (each `-1/-2`). Intermediate captures/candidate01 and its byte-identical archive under `pre-final/` remain as superseded evidence. Preliminary unmatched-path/non-triggering help probes are not used in the table.

The subsequent177 deployment passed current backup/health/history/model/capture checks, with installed ordinary7,619/app-help12,974 on Pi1.6 and synthetic paired-phone context equal to ordinary. Further deployment or rollback still requires separate authorization, current identity/idle checks, CURRENT workspace/package backup, artifact pinning and installed verification. Do not reuse the old deployment scripts blindly.
