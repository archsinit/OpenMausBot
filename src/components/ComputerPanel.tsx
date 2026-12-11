import { X } from "lucide-react";
import { t } from "@/lib/i18n";
import { useStoreDispatch } from "@/state/store-select";
import type { Bot } from "@/state/store";
import { ComputerFilesPane } from "./ComputerFilesPane";

export function ComputerPanel({ bot }: { bot: Bot }) {
  const dispatch = useStoreDispatch();
  return (
    <aside className="flex h-full w-80 max-w-full shrink-0 flex-col border-s border-line bg-surface" aria-label={t("computer.tab.files")}>
      <header className="flex items-center justify-between gap-2 px-5 py-3">
        <h2 className="min-w-0 truncate text-[14px] font-medium text-ink">{t("computer.tab.files")}</h2>
        <button type="button" aria-label={t("common.close")} className="rounded-md p-1.5 text-ink-secondary hover:bg-raised-hover" onClick={() => dispatch({ type: "toggleComputer", open: false })}>
          <X size={16} aria-hidden="true" />
        </button>
      </header>
      <ComputerFilesPane bot={bot} />
    </aside>
  );
}
