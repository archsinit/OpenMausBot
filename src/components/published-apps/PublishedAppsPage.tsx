import type { PublishedApp } from "../../../shared/published-apps";
import { t } from "@/lib/i18n";
import type { AppState } from "@/state/store";
import { useStoreDispatch, useStoreSelector } from "@/state/store-select";
import { TOOL_PAGE_TITLE, ToolPage, ToolPageHeader } from "../ToolPageShell";
import { chatOfApp, LocalAppsSection, openAppWindow } from "./LocalAppsSection";
import { LocalAppView } from "./LocalAppView";
import { openLocalApp, useOpenLocalApp } from "@/lib/local-apps";

export function chatFor(app: PublishedApp, state: Pick<AppState, "bots" | "groups">): { type: "switchTask"; botId: string; threadId: string } | { type: "select"; id: string } | null {
  const bot = state.bots.find((candidate) => candidate.id === app.bot.id);
  const holds = (owner: { threadId: string; tasks?: ReadonlyArray<{ threadId: string }> }) => owner.threadId === app.threadId || (owner.tasks ?? []).some((task) => task.threadId === app.threadId);
  if (bot && app.threadId && holds(bot)) return { type: "switchTask", botId: bot.id, threadId: app.threadId };
  const room = app.threadId ? state.groups.find(holds) : undefined;
  return room ? { type: "select", id: room.id } : bot ? { type: "select", id: bot.id } : null;
}

export function PublishedAppsPage() {
  const open = useOpenLocalApp();
  const bots = useStoreSelector((state) => state.bots);
  const dispatch = useStoreDispatch();
  if (open) return (
    <LocalAppView key={open} id={open} botOf={(id) => bots.find((bot) => bot.id === id)} onBack={() => openLocalApp(null)}
      onGoToChat={(app) => { const action = chatOfApp(app, { bots }); return action ? () => { openLocalApp(null); dispatch(action); } : undefined; }}
      onOpenWindow={openAppWindow(open)} />
  );
  return (
    <ToolPage label={t("publishedApps.title")}>
      <ToolPageHeader backLabel={t("automations.back")} onBack={() => dispatch({ type: "showChat" })}>
        <h1 className={TOOL_PAGE_TITLE}>{t("publishedApps.title")}</h1>
      </ToolPageHeader>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-5xl p-4 sm:p-6"><LocalAppsSection place="computer" alone /></div>
      </div>
    </ToolPage>
  );
}
