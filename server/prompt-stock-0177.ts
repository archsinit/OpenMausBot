import { readPromptBaseline } from "./prompt-baselines.ts";

export const REVIEWED_SIGN_IN_0177 = readPromptBaseline("sign-in.md").replace(
  "call request_sign_in with the site and a short reason and end your turn: the person signs in themselves where you work, and you are resumed to check you are signed in, then continue the task.",
  "call request_sign_in with one specific instruction and its kind, only when really blocked, for the smallest step: the person does it where you work. When resumed, re-read the page to check it was done, then continue the task.",
);

export const REVIEWED_CHROME_HOLD_0177 = " While a person controls your browser, only these work, on the tab in front: agent_browser_status, agent_browser_snapshot, agent_browser_screenshot of the visible page (no ref, selector or fullPage), agent_browser_read without url, and agent_browser_tabs with action list. Everything else waits until they hand it back; then take a new snapshot.";
