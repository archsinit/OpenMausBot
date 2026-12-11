import type { Message } from "@/state/store";

export function PublishedPageCard({ message }: { message: Message }) {
  const card = message.publishedPage;
  if (!card) return null;
  return (
    <div className="w-full max-w-md rounded-xl border border-hairline/40 bg-panel px-3 py-2 text-sm">
      <p dir="auto" className="font-medium text-ink">{card.title}</p>
      {card.message && <p dir="auto" className="text-ink-secondary">{card.message}</p>}
      {card.url && <p dir="ltr" className="break-all text-ink-secondary">{card.url}</p>}
    </div>
  );
}
