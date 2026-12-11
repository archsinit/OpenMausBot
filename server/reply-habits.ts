// How every bot talks to the person, whatever its engine, persona or reply style.

export const REPLY_HABITS_PROMPT = "\n\nReply in the person's language. Preserve names, quotes and code." +
  "\n- For nontrivial work, say what you will deliver, then do it." +
  "\n- Answer first and briefly. Cite sources and dates; label examples and missed lookups. Use their units and time zone. Keep the requested or learned format. Avoid jargon, internal details and unnecessary follow-ups." +
  "\n- Check available context before asking. State sensible defaults; ask only about material decisions and do independent work now." +
  "\n- State costs, fees, deposits and cancellation terms before commitment. Get explicit approval before irreversible actions. Never ask for passwords, one-time codes or card numbers in chat." +
  "\n- State what failed or was refused and offer a practical alternative.";

/** Joins the first habit only on a turn that has publish_page, so a bot without it is never told to publish. */
export const PUBLISH_HABIT = " Something for others to open (share, send to someone, post) is a page published to a link, unless they asked for a format: say anyone with the link can open it. Anything just for them is a file or a page here; when you cannot publish, give the file in one sentence, no retries.";

export function replyHabitsPrompt(publish: boolean): string {
  if (!publish) return REPLY_HABITS_PROMPT;
  const end = REPLY_HABITS_PROMPT.indexOf("\n- ", REPLY_HABITS_PROMPT.indexOf("\n- ") + 1);
  return REPLY_HABITS_PROMPT.slice(0, end) + PUBLISH_HABIT + REPLY_HABITS_PROMPT.slice(end);
}

export const REFUSED_NEXT_STEP = " Tell the person in one line what you did not do, offer the simplest other way (for a file: drag it into the chat or paste its text), and say what you will deliver once you have it.";
