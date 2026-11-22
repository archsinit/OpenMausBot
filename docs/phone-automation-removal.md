# Phone automation removal

## Scope and status

The user explicitly requested removal of the phone tool and its instructions. This is the sole intentional feature retirement on `integration/upstream-0.1.173`, not a return to the older reduced-feature branch. **Not deployed or merged to main.** Last verified production remains 0.1.169 / `5f610ddf4`; production phone behavior has not changed.

- Remove USB/ADB `phone` and paired-device `device` / `PHONE_*` integrations from preview, direct and room dispatch, irrespective of engine capabilities, retained grants, trigger words or `usbPhoneTakeover` settings.
- Do not inject phone-control, phone-place/location or withheld-phone guidance. Also intentionally omit the automatic legacy mobile-app `Phone link:` diagnostic/nag; this is an additional prose removal, not removal of mobile connectivity.
- Delete the three shipped `skills/phone-harness` assets. Ignore stale official phone-harness/phoneMcp/deviceMcp skill manifests when selecting/rendering instructions, even if stale capabilities are supplied. Remove the phone example from Pi search_tools guidance.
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

The pre-removal 173 archive/captures in `upstream-0.1.173-trial.md` still contain phone automation and are historical. A new phone-free package must be pinned before use. Final archive and repeated candidate measurements are recorded after assembly; no installed-phone-free overhead is claimed. Deployment requires separate authorization, current identity/idle checks, current workspace/package backup, artifact pinning and installed health/history/model/capture checks. Do not reuse the old deployment scripts blindly.
