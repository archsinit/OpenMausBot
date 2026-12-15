const READ = "trigger_info";
const CHANGE = "trigger";
const adjustment = (action: "pause" | "resume" | "run_now") => ({
  tools: [READ, CHANGE],
  text: `If the trigger_id is unknown, list automations using trigger_info and match the requested name; ask if ambiguous. Then call trigger with action=${action} and trigger_id only. Report what actually happened.`,
});

const guides = {
  find: { tools: [READ], text: "Call trigger_info with action=list and optionally trigger_id. Match by name and owner; a name alone is not an ID." },
  pause: { ...adjustment("pause"), text: "If the trigger_id is unknown, call trigger_info action=list and match the requested name; ask if ambiguous. Call trigger with action=pause and trigger_id only. Read it back with trigger_info using that ID: report paused only if enabled=false and nextRunAt=null. Do not delete it." },
  resume: adjustment("resume"),
  run_now: adjustment("run_now"),
  update: { tools: [READ, CHANGE], text: "Read the existing automation with trigger_info. Call trigger with action=update, trigger_id and only the changed fields. Keep unstated fields and report the result." },
  delete: { tools: [READ, "delete_trigger"], text: "Delete only at the person's explicit request. Find the exact trigger_id with trigger_info if needed, then call delete_trigger with that ID; do not call trigger action=delete. Do not claim success until confirmed." },
  schedule: { tools: [CHANGE], text: "Call trigger with action=create, when=schedule, name, complete instructions, and schedule. For calendar rules use five-field cron with an IANA timezone; for every N minutes use interval. No trigger_id. State what was scheduled, its local time and first run after creation." },
  app_event: { tools: [READ, CHANGE], text: "Read trigger_info action=events first. Then use trigger with action=create, when=app_event, name, complete instructions, app and event. Filter in the app rather than polling. Ask to connect an unavailable app; don't claim the automation exists yet." },
  webhook: { tools: [CHANGE], text: "Call trigger with action=create, when=webhook, name and complete instructions for a fresh conversation. Describe the result without exposing its secret URL or token." },
  limit_reset: { tools: [CHANGE], text: "Call trigger with action=create, when=limit_reset, name and instructions needed to resume. Specify a different engine or repetition only when appropriate. Don't add a time schedule." },
  script: { tools: [READ, CHANGE], text: "For a schedule whose checks usually find nothing, first read trigger_info action=script. Use a script that returns nothing on quiet ticks and returns { send: { prompt } } only when the agent needs to act." },
  check_back: { tools: ["check_back"], text: "Use check_back once for a follow-up at a specific time in the current chat. Do not create a standing automation, wait in a shell, or imply it ran already." },
  wait_until: { tools: ["wait_until"], text: "Use wait_until for a one-off observable condition rather than polling. Include follow_up only if the person asked you to do something then. End this turn after scheduling it." },
} as const;

export const AUTOMATION_GUIDE_INDEX =
  "Pick one automation action: find, pause, resume, update, run_now, delete, schedule, app_event, webhook, limit_reset, script, check_back, wait_until. Call the guide again with that action. Use reference only for the full manual.";

export function automationGuide(action: unknown): { tools: readonly string[]; text: string } | undefined {
  return typeof action === "string" && Object.hasOwn(guides, action) ? guides[action as keyof typeof guides] : undefined;
}
