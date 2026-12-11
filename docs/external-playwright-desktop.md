# Optional Playwright CLI desktop

An operator can give selected bots access to a dedicated desktop VM through the host shell. This is not an OpenMausBot browser, cloud-computer integration, default prompt section, or bundled tool. Install any bot-specific instructions as an opt-in skill only after access is verified from the bot's actual execution context.

1. Run a dedicated Chromium profile on the desktop VM, with its DevTools endpoint listening on VM loopback only. Use an SSH identity and known-host entry scoped to that VM. Do not reuse a personal browser profile or expose DevTools on the network.
2. From the OpenMausBot execution host, forward a free loopback port through SSH, replacing `desktop-vm` with an operator-configured SSH alias. Run this as the service user in the same environment as the selected bot's shell, not merely as an administrator:

   ```sh
   ssh -N -o BatchMode=yes -o StrictHostKeyChecking=yes \
     -o ExitOnForwardFailure=yes -L 127.0.0.1:19333:127.0.0.1:9333 desktop-vm
   ```

3. For a smoke test, use a unique Playwright CLI session. `attach` requires a CLI version that supports `attach --cdp` (verified with `@playwright/cli@0.1.26`). Open a disposable tab and close only that tab, not the VM browser:

   ```sh
   playwright-cli -s=desktop-smoke attach --cdp http://127.0.0.1:19333
   playwright-cli -s=desktop-smoke tab-new 'data:text/html,%3Ch1%3EDesktop%20browser%20OK%3C/h1%3E'
   playwright-cli -s=desktop-smoke eval '() => document.querySelector("h1").textContent'
   playwright-cli -s=desktop-smoke tab-close
   playwright-cli -s=desktop-smoke detach
   ```

   Expect `Desktop browser OK`. Stop the temporary tunnel after the test.

A DevTools connection controls the entire attached browser profile. A loopback address is not a per-bot permission boundary; isolate the runner or expose the endpoint only to bots authorized to use that desktop. Keep the SSH identity out of bot workspaces. Test access in the real bot sandbox and do not relax sandbox or network permissions merely to make the smoke test pass.
