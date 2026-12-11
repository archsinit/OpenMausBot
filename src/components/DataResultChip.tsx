import { Table2 } from "lucide-react";
import type { Message } from "@/state/store";

export function DataResultChip({ message }: { message: Message }) {
  const result = message.dataResult;
  if (!result) return null;
  return (
    <div className="w-full max-w-md rounded-xl border border-hairline/40 bg-panel px-3 py-2 text-sm">
      <div className="flex items-center gap-2">
        <Table2 size={16} aria-hidden="true" className="shrink-0 text-ink-tertiary" />
        <span dir="auto">{result.title}</span>
      </div>
      {result.sql && <pre dir="ltr" className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-inset p-2 text-xs"><code>{result.sql}</code></pre>}
    </div>
  );
}
