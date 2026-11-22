export const PHONE_AUTOMATION_DISABLED = "Built-in phone automation is unavailable. This call was not performed.";

// Built-in phone automation must stay off regardless of retained settings, environment or engine capabilities.
export function phoneAutomationEnabled(): boolean {
  return false;
}
